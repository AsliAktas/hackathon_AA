import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {GUI} from "https://cdn.skypack.dev/lil-gui@0.17.0";

// --- YENİ KONTROL KODUNU BURAYA EKLE ---
console.log("Script çalışmaya başladı. #map elementi:", document.querySelector("#map"));
// '?.' operatörü, #map null ise hata vermesini engeller
console.log("#map içindeki path sayısı:", document.querySelector("#map")?.querySelectorAll("path").length); 
// --- KONTROL KODU SONU ---

const API_BASE_URL = "http://127.0.0.1:8000";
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
let newsDataCache = null;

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
    strokeWidth: 2,
    hiResScalingFactor: 2,
    lowResScalingFactor: .7
}


let hoveredCountryIdx = 6;
let isTouchScreen = false;
let isHoverable = true;

const textureLoader = new THREE.TextureLoader();
let staticMapUri;
const bBoxes = [];
const dataUris = [];


bootstrap();
leaderboardBtn.addEventListener('click', showLeaderboard);
leaderboardOverlay.addEventListener('click', hideLeaderboard);
leaderboardCloseBtn.addEventListener('click', hideLeaderboard);
leaderboardModal.addEventListener('click', (event) => event.stopPropagation());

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
        enterCountry(hoveredCountryIdx);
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
    pointer.x = (eX - containerEl.offsetLeft) / containerEl.offsetWidth * 2 - 1;
    pointer.y = -((eY - containerEl.offsetTop) / containerEl.offsetHeight) * 2 + 1;
}


function initScene() {
    renderer = new THREE.WebGLRenderer({canvas: canvasEl, alpha: true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    scene = new THREE.Scene();
    scene.fog = new THREE.Fog(params.fogColor, 0, params.fogDistance);

    camera = new THREE.OrthographicCamera(-1.2, 1.2, 1.2, -1.2, 0, 3);
    camera.position.z = 1.3;

    globeGroup = new THREE.Group();
    scene.add(globeGroup);

    rayCaster = new THREE.Raycaster();
    rayCaster.far = 1.15;
    pointer = new THREE.Vector2(-1, -1);

    createOrbitControls();
    createGlobe();
    prepareHiResTextures();
    prepareLowResTextures();


    updateSize();

    gsap.ticker.add(render);
}
async function loadNewsData() {
    if (newsDataCache) return newsDataCache;
    // prefer inline data if provided
    if (window.NEWS_DATA) {
        newsDataCache = window.NEWS_DATA;
        return newsDataCache;
    }
    try {
        const resp = await fetch("data/news.json", { cache: "no-store" });
        if (!resp.ok) throw new Error("news.json yüklenemedi");
        newsDataCache = await resp.json();
    } catch (e) {
        newsDataCache = {};
        console.warn(e);
    }
    return newsDataCache;
}

// Resolve a country key in data using case/diacritic-insensitive compare and aliases
function resolveCountryKey(countryName, dataObj) {
    if (!dataObj) return null;
    if (countryName in dataObj) return countryName;

    const aliases = {
        "Turkey": "Türkiye",
        "Turkiye": "Türkiye",
        "Palestine": "Filistin",
        "State of Palestine": "Filistin",
        "Israel": "İsrail",
        "Cote d'Ivoire": "Côte d’Ivoire",
        "Ivory Coast": "Côte d’Ivoire"
    };
    if (aliases[countryName] && dataObj[aliases[countryName]]) {
        return aliases[countryName];
    }

    const normalize = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const target = normalize(countryName);
    const match = Object.keys(dataObj).find((k) => normalize(k) === target);
    return match || null;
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
    const globeGeometry = new THREE.IcosahedronGeometry(1, 20);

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

    globeStrokesMesh.renderOrder = 2;

    globeGroup.add(globeStrokesMesh, globeSelectionOuterMesh, globeColorMesh);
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
    countryNameEl.innerHTML = svgCountries[hoveredCountryIdx].getAttribute("data-name");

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

}

// Simple placeholder news store keyed by country name
const countryNews = {};

function getCountryNameByIdx(idx) {
    const el = svgCountries[idx];
    return el ? (el.getAttribute("data-name") || "Bilinmeyen Ülke") : "Bilinmeyen Ülke";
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
            try { console.debug("Country:", name, "-> key:", key); } catch(_) {}
            const perCountry = key ? data[key] : undefined;
            try { console.debug('perCountry exists:', !!perCountry, 'keys:', Object.keys(data || {}).slice(0,10)); } catch(_) {}
            if (!perCountry) {
                // fallback: placeholder items
                const items = ensureCountryNews(name);
                if (!items || !items.length) {
                    const empty = document.createElement("div");
                    empty.className = "news-empty";
                    empty.textContent = "Bu ülke için haber bulunamadı.";
                    newsListEl.appendChild(empty);
                } else {
                    items.forEach((item) => {
                        const li = document.createElement("li");
                        const a = document.createElement("a");
                        a.href = item.url || "#";
                        a.textContent = item.title + " (" + item.date + ")";
                        if (!item.url) a.addEventListener("click", (ev) => ev.preventDefault());
                        li.appendChild(a);
                        newsListEl.appendChild(li);
                    });
                }
                return;
            }

            // Render categories
            newsListEl.innerHTML = "";
            Object.keys(perCountry).forEach((categoryName) => {
                const catItems = perCountry[categoryName] || [];
                const header = document.createElement("h4");
                header.className = "news-category";
                header.textContent = categoryName;
                newsListEl.appendChild(header);

                const ul = document.createElement("ul");
                ul.className = "category-items";
                if (!catItems.length) {
                    const li = document.createElement("li");
                    li.textContent = "Bu kategoride haber yok.";
                    ul.appendChild(li);
                } else {
                    catItems.forEach((item) => {
                        const li = document.createElement("li");
                        const a = document.createElement("a");
                        a.textContent = (item.title || "Haber") + (item.date ? " (" + item.date + ")" : "");
                        if (item.url) {
                            a.href = item.url;
                            a.target = "_blank";
                            a.rel = "noopener noreferrer";

                            a.addEventListener('click', (event) => {
                                event.preventDefault();

                                const refId = `read:${item.url}`;
                                grantXp('read', refId, 10);
                                
                                window.open(item.url, '_blank');
                            });

                        } else {
                            a.href = "#";
                            a.addEventListener("click", (ev) => ev.preventDefault());
                        }
                        li.appendChild(a);
                        ul.appendChild(li);
                    });
                }
                newsListEl.appendChild(ul);
            });
        });
    }
}

function enterCountry(idx) {
    populateCountryDetail(idx);
    // show panel and make main app inert for accessibility
    document.body.classList.add("country-open");
    if (countryPanelEl) {
        countryPanelEl.setAttribute("aria-hidden", "false");
        // remove inert from panel so it can be focused
        countryPanelEl.inert = false;
    }
    // inert the rest of the page to prevent focus being trapped behind aria-hidden
    setMainContentInert(true);
    // move focus to back button for keyboard users
    try { backButtonEl && backButtonEl.focus(); } catch(_) {}
    // optionally pause globe rotation for clarity
    if (controls) controls.autoRotate = false;
}

function exitCountry() {
    // hide panel and restore main content
    document.body.classList.remove("country-open");
    if (countryPanelEl) {
        countryPanelEl.setAttribute("aria-hidden", "true");
        countryPanelEl.inert = true;
    }
    setMainContentInert(false);
    // remove focus from back button to avoid aria-hidden warnings
    try { document.activeElement && document.activeElement.blur(); } catch(_) {}
    if (controls) controls.autoRotate = true;
}

// Helper: inert the main app content except the country panel and overlays
function setMainContentInert(val) {
    // mark everything under body as inert except elements that should remain interactive
    const skipSelectors = ['.country-panel', '.leaderboard-overlay', '.leaderboard-modal'];
    const children = Array.from(document.body.children);
    children.forEach((el) => {
        // if element is the panel or overlay, skip
        if (skipSelectors.some(sel => el.matches && el.matches(sel))) return;
        try {
            el.inert = !!val;
        } catch (e) {
            // browsers without inert polyfill may throw; set aria-hidden as fallback
            if (val) el.setAttribute('aria-hidden', 'true'); else el.removeAttribute('aria-hidden');
        }
    });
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
                    setMapTexture(globeSelectionOuterMesh.material, dataUris[hoveredCountryIdx]);
                    countryNameEl.innerHTML = svgCountries[hoveredCountryIdx].getAttribute("data-name");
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

    //if (isTouchScreen && isHoverable) {
      //  isHoverable = false;
    //}

    renderer.render(scene, camera);
}

function updateSize() {
    const side = Math.min(500, Math.min(window.innerWidth, window.innerHeight) - 50);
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

async function getOrCreateUser() {
    let userId = localStorage.getItem("yapayKalemUserId");
    if (userId) {
        return userId;
    }

    userId = crypto.randomUUID();
    const displayName = `Oyuncu-${userId.substring(0, 4)}`;

    try {
        const response = await fetch(`${API_BASE_URL}/auth/signup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                user_id: userId,
                display_name: displayName
            })
        });

        if (!response.ok) throw new Error('Signup failed');

        localStorage.setItem("yapayKalemUserId", userId);
        return userId;

    } catch (error) {
        console.error("Kullanıcı oluşturulamadı:", error);
        return null;
    }
}

async function updateUserProfileUI(userId) {
    if (!userId) return;

    try {
        const response = await fetch(`${API_BASE_URL}/me/${userId}`);
        if (!response.ok) throw new Error('User data fetch failed');
        
        const data = await response.json();

        displayNameEl.textContent = data.user.display_name;
        userLevelEl.textContent = data.level;
        xpTextEl.textContent = `${data.level_progress_xp} / ${data.level_total_xp} XP`;
        
        const progressPercentage = (data.level_progress_xp / data.level_total_xp) * 100;
        xpProgressBarEl.style.width = `${progressPercentage}%`;

    } catch (error) {
        console.error("Profil güncellenemedi:", error);
        displayNameEl.textContent = "Profil Yüklenemedi";
    }
}

async function initUserProfile() {
    const userId = await getOrCreateUser();
    await updateUserProfileUI(userId);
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
    const userId = localStorage.getItem("yapayKalemUserId");
    if (!userId) return;

    try {
        const response = await fetch(`${API_BASE_URL}/xp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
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
            return;
        }

        await updateUserProfileUI(userId);
        showXpGainAnimation(amount);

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