// Socle commun à toutes les pages : en-tête, pied de page, langue et traductions.
// API publique : fetchData(), updateLang(), t(), getLang().
// Mettre <body data-header="minimal"> pour un en-tête sans navigation (page de connexion).

const LANG_STORAGE_KEY = "lang";
const LANG_NAMES = { en_us: "English", fr_fr: "Français" };
const PUBLIC_WIKI_URL = "https://www.pastanetwork.com/wiki";

let translationsCache = null;
let availableLangsCache = null;
let builtLangs = "";

function storageGet(key) {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function storageSet(key, value) {
	try {
		localStorage.setItem(key, value);
	} catch {
		
	}
}

const savedLang = storageGet(LANG_STORAGE_KEY);
let lang = savedLang || "en_us";

const svg = (body) =>
	`<svg xmlns="http://www.w3.org/2000/svg" class="nav-icon" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false" viewBox="0 0 16 16">${body}</svg>`;

const icons = {
	overview: svg(`<path d="M0 0h1v15h15v1H0zm14.817 3.113a.5.5 0 0 1 .07.704l-4.5 5.5a.5.5 0 0 1-.74.037L7.06 6.767l-3.656 5.027a.5.5 0 0 1-.808-.588l4-5.5a.5.5 0 0 1 .758-.06l2.609 2.61 4.15-5.073a.5.5 0 0 1 .704-.07"/>`),
	articles: svg(`<path d="M14 4.5V14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2h5.5zm-3 0A1.5 1.5 0 0 1 9.5 3V1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V4.5z"/><path d="M4.5 12.5A.5.5 0 0 1 5 12h3a.5.5 0 0 1 0 1H5a.5.5 0 0 1-.5-.5m0-2A.5.5 0 0 1 5 10h6a.5.5 0 0 1 0 1H5a.5.5 0 0 1-.5-.5m1.639-3.708 1.33.886 1.854-1.855a.25.25 0 0 1 .289-.047l1.888.974V8.5a.5.5 0 0 1-.5.5H5a.5.5 0 0 1-.5-.5V8s1.54-1.274 1.639-1.208M6.25 6a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5"/>`),
	categories: svg(`<path d="M0 2a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1v7.5a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 1 12.5V5a1 1 0 0 1-1-1zm2 3v7.5A1.5 1.5 0 0 0 3.5 14h9a1.5 1.5 0 0 0 1.5-1.5V5zm13-3H1v2h14zM5 7.5a.5.5 0 0 1 .5-.5h5a.5.5 0 0 1 0 1h-5a.5.5 0 0 1-.5-.5"/>`),
	administration: svg(`<path d="M2 1a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6.5a.5.5 0 0 1-1 0V1H3v14h3v-2.5a.5.5 0 0 1 .5-.5H8v4H3a1 1 0 0 1-1-1z"/><path d="M4.5 2a.5.5 0 0 0-.5.5v1a.5.5 0 0 0 .5.5h1a.5.5 0 0 0 .5-.5v-1a.5.5 0 0 0-.5-.5zm2.5.5a.5.5 0 0 1 .5-.5h1a.5.5 0 0 1 .5.5v1a.5.5 0 0 1-.5.5h-1a.5.5 0 0 1-.5-.5zm3.5-.5a.5.5 0 0 0-.5.5v1a.5.5 0 0 0 .5.5h1a.5.5 0 0 0 .5-.5v-1a.5.5 0 0 0-.5-.5zM4 5.5a.5.5 0 0 1 .5-.5h1a.5.5 0 0 1 .5.5v1a.5.5 0 0 1-.5.5h-1a.5.5 0 0 1-.5-.5zM7.5 5a.5.5 0 0 0-.5.5v1a.5.5 0 0 0 .5.5h1a.5.5 0 0 0 .5-.5v-1a.5.5 0 0 0-.5-.5zm2.5.5a.5.5 0 0 1 .5-.5h1a.5.5 0 0 1 .5.5v1a.5.5 0 0 1-.5.5h-1a.5.5 0 0 1-.5-.5zM4.5 8a.5.5 0 0 0-.5.5v1a.5.5 0 0 0 .5.5h1a.5.5 0 0 0 .5-.5v-1a.5.5 0 0 0-.5-.5zm2.5.5a.5.5 0 0 1 .5-.5h1a.5.5 0 0 1 .5.5v1a.5.5 0 0 1-.5.5h-1a.5.5 0 0 1-.5-.5zM9 13a1 1 0 0 1 1-1v-1a2 2 0 1 1 4 0v1a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1zm3-3a1 1 0 0 0-1 1v1h2v-1a1 1 0 0 0-1-1"/>`),
	user: svg(`<path d="M11 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0"/><path fill-rule="evenodd" d="M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8m8-7a7 7 0 0 0-5.468 11.37C3.242 11.226 4.805 10 8 10s4.757 1.225 5.468 2.37A7 7 0 0 0 8 1"/>`),
	chevron: `<svg xmlns="http://www.w3.org/2000/svg" class="chevron" width="12" height="12" fill="currentColor" aria-hidden="true" focusable="false" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M1.646 4.646a.5.5 0 0 1 .708 0L8 10.293l5.646-5.647a.5.5 0 0 1 .708.708l-6 6a.5.5 0 0 1-.708 0l-6-6a.5.5 0 0 1 0-.708"/></svg>`,
};

const flagUrl = (code) => `https://flagicons.lipis.dev/flags/4x3/${encodeURIComponent(code.split("_")[1] ?? code)}.svg`;
const shortCode = (code) => (code.split("_")[0] ?? code).toUpperCase();



const minimal = document.body.dataset.header === "minimal";
const header = document.querySelector("header");
header.className = "site-header";

header.innerHTML = `
	<a href="#main" class="skip-link" data-traduction="header.skip">Skip to content</a>
	<a href="/" class="brand" aria-label="Pastanetwork Wiki Manager">
		<img src="/public/pasta_logo.svg" alt="" width="38" height="38">
		<span class="brand-name">Pastanetwork <strong>Wiki Manager</strong></span>
	</a>
	${minimal ? `<span class="header-spacer" style="margin-right:auto"></span>` : `<nav class="header-nav" id="header-icons-nav" aria-label="Main navigation"></nav>`}
	<div class="header-tools">
		<div class="header-lang">
			<button type="button" class="header-tool is-bordered" id="header-lang-selector" aria-haspopup="listbox" aria-expanded="false" aria-controls="header-lang-menu" data-traduction-aria-label="header.lang" aria-label="Language">
				<img class="lang-flag" id="header-lang-flag" src="${flagUrl(lang)}" alt="">
				<span class="lang-code" id="header-lang-code">${shortCode(lang)}</span>
				${icons.chevron}
			</button>
			<ul class="lang-menu" id="header-lang-menu" role="listbox" tabindex="-1" hidden data-traduction-aria-label="header.lang" aria-label="Language"></ul>
		</div>
		${minimal ? "" : `<a href="/profil" class="header-tool" id="header-profile">${icons.user}<span class="nav-label" data-traduction="header.profile">Profile</span></a>`}
	</div>`;

// Cible du lien d'évitement.
const main = document.querySelector("main");
if (main && !main.id) main.id = "main";

function isCurrent(href) {
	const path = window.location.pathname.replace(/\/+$/, "") || "/";
	if (href === "/dashboard") return path === "/dashboard";
	return path === href || path.startsWith(`${href}/`);
}

function navLink(href, icon, key, fallback) {
	return `<a href="${href}" ${isCurrent(href) ? 'aria-current="page"' : ""}>${icon}<span class="nav-label" data-traduction="${key}">${fallback}</span></a>`;
}

async function renderNav() {
	const nav = document.getElementById("header-icons-nav");
	if (!nav) return;
	const base = [
		navLink("/dashboard", icons.overview, "dashboard.overview", "Overview"),
		navLink("/dashboard/articles", icons.articles, "dashboard.articles", "Articles"),
		navLink("/dashboard/categories", icons.categories, "dashboard.categories", "Categories"),
	].join("");
	nav.innerHTML = base;

	const profile = document.getElementById("header-profile");
	if (profile && isCurrent("/profil")) profile.setAttribute("aria-current", "page");

	// Le lien d'administration n'apparaît que pour les comptes autorisés.
	try {
		const response = await fetch("/api/v1/users/is-admin");
		if (response.ok) {
			nav.insertAdjacentHTML(
				"beforeend",
				navLink("/administration", icons.administration, "administration.title.administration", "Administration")
			);
			applyTranslations();
		}
	} catch {
		
	}
}



const footer = document.querySelector("footer");
if (footer) {
	footer.className = "site-footer";
	footer.innerHTML = `
		<p>© ${new Date().getFullYear()} Pastanetwork · <a href="${PUBLIC_WIKI_URL}" target="_blank" rel="noopener" data-traduction="footer.public_wiki">Public wiki</a></p>`;
}



export async function fetchData(url) {
	const response = await fetch(url, {
		method: "GET",
		headers: { "Content-Type": "application/json" },
	});
	if (!response.ok) {
		throw new Error(`${url} : ${response.status}`);
	}
	return await response.json();
}



async function loadTranslations(forceRefresh = false) {
	if (!forceRefresh) {
		try {
			const cachedTranslations = storageGet("translations");
			const cachedLangs = storageGet("available-translations");
			if (cachedTranslations && cachedLangs) {
				translationsCache = JSON.parse(cachedTranslations);
				availableLangsCache = JSON.parse(cachedLangs);
				return;
			}
		} catch (error) {
			console.warn(error);
		}
	}

	try {
		const [translations, langs] = await Promise.all([
			fetchData("/api/v1/client-translations"),
			fetchData("/api/v1/client-langs"),
		]);
		translationsCache = translations;
		availableLangsCache = langs;
		storageSet("translations", JSON.stringify(translations));
		storageSet("available-translations", JSON.stringify(langs));
	} catch (error) {
		console.error("Impossible de charger les traductions :", error);
	}
}

// Sans préférence enregistrée, on suit la langue du navigateur si elle est disponible.
function pickInitialLang() {
	if (savedLang || !Array.isArray(availableLangsCache)) return;
	const wanted = (navigator.language || "").toLowerCase().replace("-", "_");
	const match =
		availableLangsCache.find((code) => code === wanted) ??
		availableLangsCache.find((code) => code.split("_")[0] === wanted.split("_")[0]);
	if (match) lang = match;
}

export function getLang() {
	return lang;
}


export function t(key, fallback = key) {
	return translationsCache?.[key]?.[lang] ?? fallback;
}

const ATTRIBUTE_TARGETS = [
	["traductionPlaceholder", "placeholder"],
	["traductionAriaLabel", "aria-label"],
	["traductionTitle", "title"],
	["traductionAlt", "alt"],
];

function applyTranslations() {
	document.documentElement.lang = lang.split("_")[0];
	if (!translationsCache) return;

	for (const el of document.querySelectorAll("[data-traduction]")) {
		const translation = translationsCache[el.dataset.traduction]?.[lang];
		if (translation !== undefined && el.textContent !== translation) el.textContent = translation;
	}
	for (const [dataKey, attribute] of ATTRIBUTE_TARGETS) {
		const selector = `[data-${dataKey.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]`;
		for (const el of document.querySelectorAll(selector)) {
			const translation = translationsCache[el.dataset[dataKey]]?.[lang];
			if (translation !== undefined) el.setAttribute(attribute, translation);
		}
	}
}

export async function updateLang() {
	if (!translationsCache || !availableLangsCache) {
		await loadTranslations();
	}
	if (!translationsCache || !availableLangsCache) {
		document.documentElement.lang = lang.split("_")[0];
		return;
	}
	applyTranslations();
	buildLangMenu();
}



const langButton = document.getElementById("header-lang-selector");
const langMenu = document.getElementById("header-lang-menu");

function buildLangMenu() {
	const signature = `${lang}|${(availableLangsCache ?? []).join(",")}`;
	if (signature === builtLangs) return;
	builtLangs = signature;

	langMenu.innerHTML = "";
	for (const code of availableLangsCache) {
		const item = document.createElement("li");
		item.setAttribute("role", "option");
		item.tabIndex = -1;
		item.dataset.value = code;
		item.setAttribute("aria-selected", String(code === lang));
		item.innerHTML = `<img class="lang-flag" src="${flagUrl(code)}" alt=""><span>${LANG_NAMES[code] ?? code}</span>`;
		item.addEventListener("click", () => selectLang(code));
		langMenu.appendChild(item);
	}
	document.getElementById("header-lang-flag").src = flagUrl(lang);
	document.getElementById("header-lang-code").textContent = shortCode(lang);
}

function openLangMenu() {
	langMenu.hidden = false;
	langButton.setAttribute("aria-expanded", "true");
	(langMenu.querySelector('[aria-selected="true"]') ?? langMenu.firstElementChild)?.focus();
}

function closeLangMenu({ focusButton = false } = {}) {
	langMenu.hidden = true;
	langButton.setAttribute("aria-expanded", "false");
	if (focusButton) langButton.focus();
}

function selectLang(code) {
	lang = code;
	storageSet(LANG_STORAGE_KEY, lang);
	closeLangMenu({ focusButton: true });
	applyTranslations();
	buildLangMenu();
	document.dispatchEvent(new CustomEvent("langchange", { detail: { lang } }));
}

langButton.addEventListener("click", () => (langMenu.hidden ? openLangMenu() : closeLangMenu()));

langButton.addEventListener("keydown", (event) => {
	if (event.key === "ArrowDown" && langMenu.hidden) {
		event.preventDefault();
		openLangMenu();
	}
});

langMenu.addEventListener("keydown", (event) => {
	const items = [...langMenu.querySelectorAll("li")];
	const index = items.indexOf(document.activeElement);
	if (event.key === "ArrowDown" || event.key === "ArrowUp") {
		event.preventDefault();
		const step = event.key === "ArrowDown" ? 1 : -1;
		items[(index + step + items.length) % items.length]?.focus();
	} else if (event.key === "Enter" || event.key === " ") {
		event.preventDefault();
		if (index !== -1) selectLang(items[index].dataset.value);
	} else if (event.key === "Escape" || event.key === "Tab") {
		closeLangMenu({ focusButton: event.key === "Escape" });
	}
});

document.addEventListener("click", (event) => {
	if (!langMenu.hidden && !langButton.contains(event.target) && !langMenu.contains(event.target)) {
		closeLangMenu();
	}
});



renderNav();
await loadTranslations(false);
pickInitialLang();
updateLang();
loadTranslations(true).then(() => {
	pickInitialLang();
	updateLang();
});
