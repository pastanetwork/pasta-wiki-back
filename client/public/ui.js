import { fetchData, t, updateLang } from "/public/global.js";

export { t };

export const WIKI_BASE_URL = "https://www.pastanetwork.gg/wiki";

export const NONE_CATEGORY = "none";



const svg = (path, size = 18) =>
	`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" fill="currentColor" aria-hidden="true" focusable="false" viewBox="0 0 16 16">${path}</svg>`;

export const icons = {
	trash: svg(`<path d="M5.5 5.5A.5.5 0 0 1 6 6v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5m2.5 0a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5m3 .5a.5.5 0 0 0-1 0v6a.5.5 0 0 0 1 0z"/><path d="M14.5 3a1 1 0 0 1-1 1H13v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4h-.5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1H6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1h3.5a1 1 0 0 1 1 1zM4.118 4 4 4.059V13a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V4.059L11.882 4zM2.5 3h11V2h-11z"/>`),
	pen: svg(`<path d="M12.146.146a.5.5 0 0 1 .708 0l3 3a.5.5 0 0 1 0 .708l-10 10a.5.5 0 0 1-.168.11l-5 2a.5.5 0 0 1-.65-.65l2-5a.5.5 0 0 1 .11-.168zM11.207 2.5 13.5 4.793 14.793 3.5 12.5 1.207zm1.586 3L10.5 3.207 4 9.707V10h.5a.5.5 0 0 1 .5.5v.5h.5a.5.5 0 0 1 .5.5v.5h.293zm-9.761 5.175-.106.106-1.528 3.821 3.821-1.528.106-.106A.5.5 0 0 1 5 12.5V12h-.5a.5.5 0 0 1-.5-.5V11h-.5a.5.5 0 0 1-.468-.325"/>`),
	external: svg(`<path fill-rule="evenodd" d="M8.636 3.5a.5.5 0 0 0-.5-.5H1.5A1.5 1.5 0 0 0 0 4.5v10A1.5 1.5 0 0 0 1.5 16h10a1.5 1.5 0 0 0 1.5-1.5V7.864a.5.5 0 0 0-1 0V14.5a.5.5 0 0 1-.5.5h-10a.5.5 0 0 1-.5-.5v-10a.5.5 0 0 1 .5-.5h6.636a.5.5 0 0 0 .5-.5"/><path fill-rule="evenodd" d="M16 .5a.5.5 0 0 0-.5-.5h-5a.5.5 0 0 0 0 1h3.793L6.146 9.146a.5.5 0 1 0 .708.708L15 1.707V5.5a.5.5 0 0 0 1 0z"/>`),
	refresh: svg(`<path fill-rule="evenodd" d="M8 3a5 5 0 1 0 4.546 2.914.5.5 0 0 1 .908-.417A6 6 0 1 1 8 2z"/><path d="M8 4.466V.534a.25.25 0 0 1 .41-.192l2.36 1.966c.12.1.12.284 0 .384L8.41 4.658A.25.25 0 0 1 8 4.466"/>`),
	search: svg(`<path d="M11.742 10.344a6.5 6.5 0 1 0-1.397 1.398h-.001q.044.06.098.115l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85a1 1 0 0 0-.115-.1zM12 6.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0"/>`, 16),
	sort: svg(`<path d="M3.5 2.5a.5.5 0 0 0-1 0v8.793l-1.146-1.147a.5.5 0 0 0-.708.708l2 1.999.007.007a.497.497 0 0 0 .7-.006l2-2a.5.5 0 0 0-.707-.708L3.5 11.293zm3.5 1a.5.5 0 0 1 .5-.5h7a.5.5 0 0 1 0 1h-7a.5.5 0 0 1-.5-.5M7.5 6a.5.5 0 0 0 0 1h5a.5.5 0 0 0 0-1zm0 3a.5.5 0 0 0 0 1h3a.5.5 0 0 0 0-1zm0 3a.5.5 0 0 0 0 1h1a.5.5 0 0 0 0-1z"/>`, 14),
	close: svg(`<path d="M2.146 2.854a.5.5 0 1 1 .708-.708L8 7.293l5.146-5.147a.5.5 0 0 1 .708.708L8.707 8l5.147 5.146a.5.5 0 0 1-.708.708L8 8.707l-5.146 5.147a.5.5 0 0 1-.708-.708L7.293 8z"/>`, 14),
	gear: svg(`<path d="M8 4.754a3.246 3.246 0 1 0 0 6.492 3.246 3.246 0 0 0 0-6.492M5.754 8a2.246 2.246 0 1 1 4.492 0 2.246 2.246 0 0 1-4.492 0"/><path d="M9.796 1.343c-.527-1.79-3.065-1.79-3.592 0l-.094.319a.873.873 0 0 1-1.255.52l-.292-.16c-1.64-.892-3.433.902-2.54 2.541l.159.292a.873.873 0 0 1-.52 1.255l-.319.094c-1.79.527-1.79 3.065 0 3.592l.319.094a.873.873 0 0 1 .52 1.255l-.16.292c-.892 1.64.901 3.434 2.541 2.54l.292-.159a.873.873 0 0 1 1.255.52l.094.319c.527 1.79 3.065 1.79 3.592 0l.094-.319a.873.873 0 0 1 1.255-.52l.292.16c1.64.893 3.434-.902 2.54-2.541l-.159-.292a.873.873 0 0 1 .52-1.255l.319-.094c1.79-.527 1.79-3.065 0-3.592l-.319-.094a.873.873 0 0 1-.52-1.255l.16-.292c.893-1.64-.902-3.433-2.541-2.54l-.292.159a.873.873 0 0 1-1.255-.52zm-2.633.283c.246-.835 1.428-.835 1.674 0l.094.319a1.873 1.873 0 0 0 2.693 1.115l.291-.16c.764-.415 1.6.42 1.184 1.185l-.159.292a1.873 1.873 0 0 0 1.116 2.692l.318.094c.835.246.835 1.428 0 1.674l-.319.094a1.873 1.873 0 0 0-1.115 2.693l.16.291c.415.764-.42 1.6-1.185 1.184l-.291-.159a1.873 1.873 0 0 0-2.693 1.116l-.094.318c-.246.835-1.428.835-1.674 0l-.094-.319a1.873 1.873 0 0 0-2.692-1.115l-.292.16c-.764.415-1.6-.42-1.184-1.185l.159-.291A1.873 1.873 0 0 0 1.945 8.93l-.319-.094c-.835-.246-.835-1.428 0-1.674l.319-.094A1.873 1.873 0 0 0 3.06 4.377l-.16-.292c-.415-.764.42-1.6 1.185-1.184l.292.159a1.873 1.873 0 0 0 2.692-1.115z"/>`),
	arrowLeft: svg(`<path fill-rule="evenodd" d="M15 8a.5.5 0 0 0-.5-.5H2.707l3.147-3.146a.5.5 0 1 0-.708-.708l-4 4a.5.5 0 0 0 0 .708l4 4a.5.5 0 0 0 .708-.708L2.707 8.5H14.5A.5.5 0 0 0 15 8"/>`, 16),
	plus: svg(`<path d="M8 2a.5.5 0 0 1 .5.5v5h5a.5.5 0 0 1 0 1h-5v5a.5.5 0 0 1-1 0v-5h-5a.5.5 0 0 1 0-1h5v-5A.5.5 0 0 1 8 2"/>`, 16),
};



export function escapeHtml(value) {
	return String(value ?? "")
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

export function normalise(input) {
	return String(input ?? "")
		.toLowerCase()
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.trim();
}

export function URLize(input) {
	return String(input ?? "")
		.toLowerCase()
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.replace(/[^a-z0-9]+/g, "_");
}

export function categoryKey(name, lang) {
	return `${lang}|${name}`;
}

export function parseCategoryKey(key) {
	const sep = key.indexOf("|");
	return { lang: key.slice(0, sep), name: key.slice(sep + 1) };
}

export function wikiArticleUrl(article) {
	return `${WIKI_BASE_URL}/${encodeURIComponent(article.lang)}/${encodeURIComponent(article.category_urlized)}/${encodeURIComponent(article.title_urlized)}`;
}

export function wikiCategoryUrl(category) {
	return `${WIKI_BASE_URL}/${encodeURIComponent(category.lang)}/${encodeURIComponent(category.title_urlized)}`;
}

export function articleEditUrl(article) {
	const params = new URLSearchParams({
		category: article.category_urlized,
		article: article.title_urlized,
		lang: article.lang,
	});
	return `/dashboard/articles/edit?${params}`;
}

export function categoryEditUrl(category) {
	const params = new URLSearchParams({ category: category.title_urlized, lang: category.lang });
	return `/dashboard/categories/edit?${params}`;
}

export function isEmptyContent(content) {
	return String(content ?? "").trim() === "";
}

export function compareText(a, b) {
	return String(a ?? "").localeCompare(String(b ?? ""), undefined, { sensitivity: "base", numeric: true });
}

export function debounce(fn, delay) {
	let timer = null;
	const wrapped = (...args) => {
		clearTimeout(timer);
		timer = setTimeout(() => fn(...args), delay);
	};
	wrapped.cancel = () => clearTimeout(timer);
	return wrapped;
}

export async function loadList(url) {
	const response = await fetchData(url);
	if (!response || !Array.isArray(response.data)) {
		throw new Error(`Réponse inattendue pour ${url}`);
	}
	return response.data;
}

export async function api(method, url, body, { keepalive = false } = {}) {
	try {
		const response = await fetch(url, {
			method,
			headers: { "Content-Type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
			keepalive,
		});
		let data = null;
		if ((response.headers.get("content-type") || "").includes("application/json")) {
			data = await response.json().catch(() => null);
		}
		if (!response.ok) console.error(`Requête ${method} ${url} échouée :`, response.status, data);
		return { ok: response.ok, status: response.status, data };
	} catch (error) {
		console.error(`Erreur réseau ${method} ${url} :`, error);
		return { ok: false, status: 0, data: null };
	}
}

export async function runSequential(items, task) {
	let succeeded = 0;
	for (const item of items) {
		const result = await task(item);
		if (result?.ok) succeeded++;
	}
	return { succeeded, failed: items.length - succeeded };
}

export function tr(key, fallback, tag = "span") {
	return `<${tag} data-traduction="${escapeHtml(key)}">${escapeHtml(fallback)}</${tag}>`;
}

export function translate() {
	try {
		return updateLang();
	} catch (error) {
		console.error("Erreur de traduction :", error);
	}
}

let toastZone = null;

function getToastZone() {
	if (!toastZone) {
		toastZone = document.createElement("div");
		toastZone.className = "toast-zone";
		toastZone.setAttribute("role", "status");
		toastZone.setAttribute("aria-live", "polite");
		document.body.appendChild(toastZone);
	}
	return toastZone;
}


export function toast(html, { type = "info", duration = 4500, action = null } = {}) {
	const el = document.createElement("div");
	el.className = `toast toast-${type}`;
	el.innerHTML = `<div class="toast-body">${html}</div>`;

	if (action) {
		const actionEl = document.createElement(action.href ? "a" : "button");
		actionEl.className = "toast-action";
		actionEl.innerHTML = action.html;
		if (action.href) actionEl.href = action.href;
		else actionEl.type = "button";
		actionEl.addEventListener("click", () => {
			action.onClick?.();
			close();
		});
		el.appendChild(actionEl);
	}

	const closeBtn = document.createElement("button");
	closeBtn.type = "button";
	closeBtn.className = "toast-close";
	closeBtn.setAttribute("aria-label", t("ui.close", "Close"));
	closeBtn.dataset.traductionAriaLabel = "ui.close";
	closeBtn.innerHTML = icons.close;
	closeBtn.addEventListener("click", () => close());
	el.appendChild(closeBtn);

	getToastZone().appendChild(el);
	translate();

	let timer = duration > 0 ? setTimeout(close, duration) : null;
	el.addEventListener("mouseenter", () => clearTimeout(timer));
	el.addEventListener("mouseleave", () => {
		if (duration > 0) timer = setTimeout(close, duration);
	});

	function close() {
		clearTimeout(timer);
		el.classList.add("toast-leaving");
		setTimeout(() => el.remove(), 200);
	}
	return close;
}

export const notify = {
	saved: () => toast(tr("ui.toast.saved", "Changes saved."), { type: "success" }),
	error: () =>
		toast(tr("ui.toast.error", "The server rejected the request. Check the console for details."), {
			type: "error",
			duration: 7000,
		}),
	loadError: () =>
		toast(tr("ui.toast.load_error", "Unable to load data from the server."), { type: "error", duration: 0 }),
};


export function confirmDialog({
	titleHtml = tr("alert.title.confirm_action", "Confirm action"),
	bodyHtml,
	confirmHtml = tr("alert.button.confirm", "Confirm"),
	danger = true,
	requireAgreement = true,
}) {
	return new Promise((resolve) => {
		const dialog = document.createElement("dialog");
		dialog.className = "modal";
		dialog.setAttribute("aria-labelledby", "modal-title");
		dialog.innerHTML = `
			<form method="dialog" class="modal-content">
				<h2 id="modal-title" class="modal-title">${titleHtml}</h2>
				<div class="modal-body">${bodyHtml}</div>
				${
					requireAgreement
						? `<label class="agreement">
								<input type="checkbox" data-role="agree">
								${tr("article.alert.confirm_agree", "I understand this action is irreversible and can't be undone.")}
							</label>`
						: ""
				}
				<div class="modal-actions">
					<button type="submit" value="cancel" class="btn btn-ghost" data-role="cancel">${tr("alert.button.undo", "Cancel")}</button>
					<button type="submit" value="confirm" class="btn ${danger ? "btn-danger" : "btn-primary"}" data-role="confirm" ${requireAgreement ? "disabled" : ""}>${confirmHtml}</button>
				</div>
			</form>`;

		const agree = dialog.querySelector('[data-role="agree"]');
		const confirmBtn = dialog.querySelector('[data-role="confirm"]');
		agree?.addEventListener("change", () => (confirmBtn.disabled = !agree.checked));

		dialog.addEventListener("click", (event) => {
			if (event.target === dialog) dialog.close("cancel");
		});
		dialog.addEventListener("close", () => {
			resolve(dialog.returnValue === "confirm");
			dialog.remove();
		});

		document.body.appendChild(dialog);
		translate();
		dialog.showModal();
		dialog.querySelector('[data-role="cancel"]').focus();
	});
}

export function readParams() {
	return new URLSearchParams(window.location.search);
}

export function writeParams(values) {
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(values)) {
		if (value !== "" && value !== null && value !== undefined) params.set(key, value);
	}
	const query = params.toString();
	history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
}

export function isTyping(event) {
	const el = event.target;
	return el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
}

export function bindSearchShortcut(input) {
	document.addEventListener("keydown", (event) => {
		if (event.key === "/" && !isTyping(event) && !event.ctrlKey && !event.metaKey) {
			event.preventDefault();
			input.focus();
			input.select();
		}
	});
	input.addEventListener("keydown", (event) => {
		if (event.key === "Escape" && input.value !== "") {
			event.stopPropagation();
			input.value = "";
			input.dispatchEvent(new Event("input"));
		}
	});
}

export function switchHtml({ checked, label, dataType = "enabled", extra = "" }) {
	return `
		<label class="switch">
			<input type="checkbox" role="switch" data-type="${dataType}" ${checked ? "checked" : ""} aria-label="${escapeHtml(label)}" ${extra}>
			<span class="switch-track" aria-hidden="true"></span>
		</label>`;
}

export function stateBadge(enabled) {
	return enabled
		? `<span class="badge badge-success">${tr("ui.state.published", "Published")}</span>`
		: `<span class="badge badge-muted">${tr("ui.state.hidden", "Hidden")}</span>`;
}

export function emptyRow(colspan, html) {
	return `<tr class="empty-row"><td colspan="${colspan}"><div class="empty-state">${html}</div></td></tr>`;
}

export function skeletonRows(colspan, count = 5) {
	return Array.from(
		{ length: count },
		() => `<tr class="skeleton-row" aria-hidden="true"><td colspan="${colspan}"><span class="skeleton"></span></td></tr>`
	).join("");
}

export function bindSortHeaders(table, state, onChange) {
	const headers = table.querySelectorAll("th[data-sort]");
	const paint = () => {
		for (const th of headers) {
			const active = th.dataset.sort === state.sort;
			th.setAttribute("aria-sort", active ? (state.dir === "asc" ? "ascending" : "descending") : "none");
		}
	};
	for (const th of headers) {
		th.querySelector("button").addEventListener("click", () => {
			if (state.sort === th.dataset.sort) state.dir = state.dir === "asc" ? "desc" : "asc";
			else {
				state.sort = th.dataset.sort;
				state.dir = "asc";
			}
			paint();
			onChange();
		});
	}
	paint();
	return paint;
}

export function createSelection({ table, bar, countEl, onChange }) {
	const selected = new Set();
	const master = table.querySelector('[data-role="select-all"]');

	function visibleKeys() {
		return [...table.querySelectorAll('tbody [data-type="select"]')].map((cb) => cb.value);
	}

	function sync() {
		const keys = visibleKeys();
		const selectedVisible = keys.filter((k) => selected.has(k)).length;
		master.checked = keys.length > 0 && selectedVisible === keys.length;
		master.indeterminate = selectedVisible > 0 && selectedVisible < keys.length;
		bar.hidden = selected.size === 0;
		countEl.textContent = String(selected.size);
		onChange?.();
	}

	master.addEventListener("change", () => {
		for (const key of visibleKeys()) master.checked ? selected.add(key) : selected.delete(key);
		for (const cb of table.querySelectorAll('tbody [data-type="select"]')) cb.checked = master.checked;
		sync();
	});

	table.addEventListener("change", (event) => {
		const cb = event.target.closest('tbody [data-type="select"]');
		if (!cb) return;
		cb.checked ? selected.add(cb.value) : selected.delete(cb.value);
		sync();
	});

	return {
		has: (key) => selected.has(key),
		keys: () => [...selected],
		clear() {
			selected.clear();
			for (const cb of table.querySelectorAll('tbody [data-type="select"]')) cb.checked = false;
			sync();
		},

		retain(existingKeys) {
			for (const key of [...selected]) if (!existingKeys.has(key)) selected.delete(key);
			sync();
		},
		sync,
	};
}

export function formatTime(date = new Date()) {
	return date.toLocaleTimeString(document.documentElement.lang || undefined, { hour: "2-digit", minute: "2-digit" });
}

const pageLocale = () => document.documentElement.lang || undefined;

export function formatNumber(value) {
	return Number(value ?? 0).toLocaleString(pageLocale());
}

export function formatDate(value, { time = true } = {}) {
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) return "—";
	return new Intl.DateTimeFormat(pageLocale(), {
		day: "numeric",
		month: "long",
		year: "numeric",
		...(time ? { hour: "2-digit", minute: "2-digit" } : {}),
	}).format(date);
}

export function formatRelative(value) {
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) return "";
	const seconds = Math.round((date.getTime() - Date.now()) / 1000);
	const units = [
		["year", 31536000],
		["month", 2592000],
		["week", 604800],
		["day", 86400],
		["hour", 3600],
		["minute", 60],
	];
	const rtf = new Intl.RelativeTimeFormat(pageLocale(), { numeric: "auto" });
	for (const [unit, size] of units) {
		if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
	}
	return rtf.format(seconds, "second");
}

export function describeUserAgent(ua) {
	const text = String(ua ?? "");
	const browser =
		/Edg\//.test(text) ? "Edge"
		: /OPR\/|Opera/.test(text) ? "Opera"
		: /Firefox\//.test(text) ? "Firefox"
		: /Chrome\//.test(text) ? "Chrome"
		: /Safari\//.test(text) ? "Safari"
		: /curl|wget|python|node|axios|postman/i.test(text) ? text.split("/")[0]
		: "";
	const os =
		/Windows/.test(text) ? "Windows"
		: /Android/.test(text) ? "Android"
		: /iPhone|iPad|iOS/.test(text) ? "iOS"
		: /Mac OS X|Macintosh/.test(text) ? "macOS"
		: /Linux/.test(text) ? "Linux"
		: "";
	return [browser, os].filter(Boolean).join(" · ") || text.slice(0, 40) || "—";
}

export function statusTone(status) {
	const text = String(status ?? "").toLowerCase();
	if (/^(true|ok|200|success|succes|succès|accepted|valid|connected|logged)/.test(text)) return "success";
	if (/(false|fail|échec|echec|error|erreur|denied|refus|invalid|40\d|50\d|blocked|wrong)/.test(text)) return "failure";
	return "neutral";
}

export function initials(name) {
	return String(name ?? "?")
		.replace(/[_\-.]+/g, " ")
		.trim()
		.split(/\s+/)
		.slice(0, 2)
		.map((part) => part[0]?.toUpperCase() ?? "")
		.join("") || "?";
}

export const ACCOUNT_RULES = {
	username: /^[a-zA-Z0-9]{5,32}$/,
	emailMax: 32,
};

const PASSWORD_CHECKS = [
	{ key: "length", test: (pw) => pw.length >= 8, fallback: "8 characters or more" },
	{ key: "upper", test: (pw) => /[A-Z]/.test(pw), fallback: "An uppercase letter" },
	{ key: "lower", test: (pw) => /[a-z]/.test(pw), fallback: "A lowercase letter" },
	{ key: "digit", test: (pw) => /[0-9]/.test(pw), fallback: "A digit" },
	{ key: "special", test: (pw) => /[^\w]/.test(pw), fallback: "A special character (not _)" },
];

export function isPasswordValid(password) {
	return PASSWORD_CHECKS.every((rule) => rule.test(password));
}

export function passwordChecklistHtml(id) {
	return `<ul class="pw-rules" id="${escapeHtml(id)}" aria-live="polite">${PASSWORD_CHECKS.map(
		(rule) => `<li data-rule="${rule.key}"><span data-traduction="account.password.${rule.key}">${escapeHtml(rule.fallback)}</span></li>`
	).join("")}</ul>`;
}

export function updatePasswordChecklist(list, password) {
	for (const rule of PASSWORD_CHECKS) {
		list.querySelector(`[data-rule="${rule.key}"]`)?.setAttribute("data-ok", String(rule.test(password)));
	}
}

export function messageOf(result) {
	const payload = result?.data;
	if (typeof payload?.data === "string") return payload.data;
	if (typeof payload?.msg === "string") return payload.msg;
	return "";
}


export function askTwoFactor({
	titleHtml = tr("alert.title.confirm_action", "Confirm action"),
	bodyHtml = "",
	confirmHtml = tr("alert.button.confirm", "Confirm"),
	danger = false,
	onConfirm,
}) {
	return new Promise((resolve) => {
		const dialog = document.createElement("dialog");
		dialog.className = "modal";
		dialog.setAttribute("aria-labelledby", "tfa-modal-title");
		dialog.innerHTML = `
			<form method="dialog" class="modal-content" novalidate>
				<h2 id="tfa-modal-title" class="modal-title">${titleHtml}</h2>
				<div class="modal-body">
					${bodyHtml}
					<label for="tfa-modal-code" data-traduction="profil.alert.confirm_2fa_code">Open your 2FA application and confirm the provided code.</label>
					<input type="text" class="input code-input" id="tfa-modal-code" inputmode="numeric" maxlength="7"
						autocomplete="one-time-code" placeholder="000 000" aria-describedby="tfa-modal-error">
					<p class="field-hint" id="tfa-modal-error" data-state="error"></p>
				</div>
				<div class="modal-actions">
					<button type="submit" value="cancel" class="btn btn-ghost" formnovalidate>${tr("alert.button.undo", "Cancel")}</button>
					<button type="submit" value="confirm" class="btn ${danger ? "btn-danger" : "btn-primary"}" data-role="confirm">
						<span class="spinner" aria-hidden="true"></span>${confirmHtml}
					</button>
				</div>
			</form>`;

		const form = dialog.querySelector("form");
		const input = dialog.querySelector("#tfa-modal-code");
		const error = dialog.querySelector("#tfa-modal-error");
		const confirmBtn = dialog.querySelector('[data-role="confirm"]');
		let succeeded = false;

		input.addEventListener("input", () => {
			const digits = input.value.replace(/\D/g, "").slice(0, 6);
			input.value = digits.length > 3 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits;
			error.textContent = "";
			input.removeAttribute("aria-invalid");
			if (digits.length === 6 && !confirmBtn.disabled) form.requestSubmit(confirmBtn);
		});

		form.addEventListener("submit", async (event) => {
			if (event.submitter?.value !== "confirm") return;
			event.preventDefault();
			const code = input.value.replace(/\D/g, "");
			if (!/^\d{6}$/.test(code)) {
				error.textContent = t("connect.error.code", "The code must have 6 digits.");
				input.setAttribute("aria-invalid", "true");
				input.focus();
				return;
			}
			confirmBtn.disabled = true;
			confirmBtn.setAttribute("aria-busy", "true");
			const result = await onConfirm(code);
			confirmBtn.disabled = false;
			confirmBtn.setAttribute("aria-busy", "false");
			if (result?.ok) {
				succeeded = true;
				dialog.close("confirm");
				return;
			}
			input.value = "";
			input.setAttribute("aria-invalid", "true");
			error.textContent = result?.message || t("connect.error.code_rejected", "This code was rejected. Wait for the next one and try again.");
			input.focus();
		});

		dialog.addEventListener("click", (event) => {
			if (event.target === dialog) dialog.close("cancel");
		});
		dialog.addEventListener("close", () => {
			resolve(succeeded);
			dialog.remove();
		});

		document.body.appendChild(dialog);
		translate();
		dialog.showModal();
		input.focus();
	});
}
