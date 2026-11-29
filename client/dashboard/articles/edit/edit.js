import {
	NONE_CATEGORY,
	api,
	articleEditUrl,
	categoryKey,
	compareText,
	confirmDialog,
	debounce,
	escapeHtml,
	formatTime,
	icons,
	loadList,
	normalise,
	notify,
	parseCategoryKey,
	readParams,
	toast,
	tr,
	translate,
	URLize,
	wikiArticleUrl,
} from "/public/ui.js";

const AUTOSAVE_DELAY = 1200;
const VIEW_STORAGE_KEY = "pastanetwork-wiki-editor-view";

const el = {
	backIcon: document.getElementById("article-edit-back-icon"),
	title: document.getElementById("article-edit-title"),
	lang: document.getElementById("article-edit-lang"),
	category: document.getElementById("article-edit-category"),
	stateBadge: document.getElementById("article-edit-state"),
	status: document.getElementById("save-status"),
	viewMode: document.getElementById("view-mode"),
	enabled: document.getElementById("article-edit-enabled"),
	wiki: document.getElementById("article-edit-wiki"),
	settingsOpen: document.getElementById("article-edit-settings-open"),
	saveBtn: document.getElementById("article-edit-save"),
	toolbar: document.getElementById("md-toolbar"),
	main: document.getElementById("editor-main"),
	editor: document.getElementById("editor"),
	previewPane: document.querySelector(".preview-pane"),
	preview: document.getElementById("preview"),
	stats: {
		words: document.getElementById("stat-words"),
		chars: document.getElementById("stat-chars"),
		lines: document.getElementById("stat-lines"),
		reading: document.getElementById("stat-reading"),
	},
	settings: document.getElementById("article-settings"),
	settingsForm: document.getElementById("article-settings-form"),
	newTitle: document.getElementById("article-edit-new-title-input"),
	selectCategory: document.getElementById("article-edit-select-category"),
	settingsHint: document.getElementById("article-settings-hint"),
	deleteBtn: document.getElementById("article-edit-delete"),
};

el.backIcon.innerHTML = icons.arrowLeft;
el.wiki.innerHTML = icons.external;
el.settingsOpen.innerHTML = icons.gear;

let article = null; // état connu du serveur
let allArticles = [];
let categories = [];
let savedContent = "";
let saveState = "idle";
let lastSavedAt = null;
let queue = Promise.resolve();

/* ══ Chargement ══ */

async function load() {
	let arts;
	try {
		[arts, categories] = await Promise.all([
			loadList("/api/v1/articles/all"),
			loadList("/api/v1/categories/all"),
		]);
	} catch (error) {
		console.error("Erreur lors du chargement des données :", error);
		notify.loadError();
		setStatus("error-load");
		return false;
	}
	allArticles = arts;

	const params = readParams();
	const lang = params.get("lang");
	const found = arts.find(
		(a) =>
			a.category_urlized === params.get("category") &&
			a.title_urlized === params.get("article") &&
			(!lang || a.lang === lang)
	);
	if (!found) {
		window.location.replace("/dashboard/articles");
		return false;
	}

	article = { ...found, content: found.content ?? "" };
	savedContent = article.content;
	el.editor.value = article.content;
	el.editor.disabled = false;
	el.enabled.checked = Boolean(article.enabled);

	renderHeader();
	renderPreview();
	updateStats();
	setStatus("saved");
	return true;
}

function renderHeader() {
	el.title.textContent = article.title;
	document.title = `${article.title} - Edit Article - Pastanetwork Wiki Manager`;
	el.lang.textContent = article.lang;

	if (article.category === NONE_CATEGORY) {
		el.category.innerHTML = `<span class="badge badge-danger">${tr("ui.badge.no_category", "No category")}</span>`;
	} else {
		const href = `/dashboard/articles?${new URLSearchParams({ lang: article.lang, category: article.category_urlized })}`;
		el.category.innerHTML = `<a class="link" href="${escapeHtml(href)}">${escapeHtml(article.category)}</a>`;
	}
	el.stateBadge.innerHTML = article.enabled
		? `<span class="badge badge-success">${tr("ui.state.published", "Published")}</span>`
		: `<span class="badge badge-muted">${tr("ui.state.hidden", "Hidden")}</span>`;

	const noCategory = article.category === NONE_CATEGORY;
	el.wiki.hidden = noCategory;
	if (!noCategory) el.wiki.href = wikiArticleUrl(article);
	translate();
}

/* ══ Enregistrement ══ */

function isDirty() {
	return el.editor.value !== savedContent;
}

function setStatus(next) {
	saveState = next;
	el.status.dataset.state = next.startsWith("error") ? "error" : next;
	el.saveBtn.disabled = next === "saving" || next === "error-load";

	switch (next) {
		case "saved":
			el.status.innerHTML = lastSavedAt
				? `${tr("ui.editor.saved_at", "Saved at")} ${formatTime(lastSavedAt)}`
				: tr("ui.editor.up_to_date", "Up to date");
			break;
		case "dirty":
			el.status.innerHTML = tr("ui.editor.unsaved", "Unsaved changes");
			break;
		case "saving":
			el.status.innerHTML = tr("ui.editor.saving", "Saving…");
			break;
		case "error":
			el.status.innerHTML = `${tr("ui.editor.save_failed", "Save failed.")} <button type="button" data-action="retry">${tr("ui.retry", "Retry")}</button>`;
			break;
		case "error-load":
			el.status.innerHTML = tr("ui.load_error.article", "Unable to load the article");
			break;
		default:
			el.status.textContent = "";
	}
	translate();
}

el.status.addEventListener("click", (event) => {
	if (event.target.closest('[data-action="retry"]')) saveNow();
});

// Toutes les écritures passent par cette file : jamais deux requêtes en parallèle,
// et chaque requête part de l'état réellement confirmé par le serveur.
function pushUpdate(changes = {}, { keepalive = false } = {}) {
	const task = async () => {
		const content = el.editor.value;
		const next = {
			category: article.category,
			lang: article.lang,
			title: article.title,
			enabled: article.enabled,
			...changes,
		};
		setStatus("saving");
		const result = await api("PUT", "/api/v1/articles/modify", {
			category: { name: next.category, lang: next.lang },
			prev_category: { name: article.category, lang: article.lang },
			title: next.title,
			prev_title: article.title,
			content,
			enabled: next.enabled,
			prev_enabled: article.enabled,
		}, { keepalive });

		if (result.ok) {
			Object.assign(article, next, { content });
			savedContent = content;
			lastSavedAt = new Date();
			if (isDirty()) {
				setStatus("dirty");
				autosave();
			} else {
				setStatus("saved");
			}
		} else {
			setStatus("error");
		}
		return result;
	};
	const run = queue.then(task);
	queue = run.catch(() => {});
	return run;
}

const autosave = debounce(() => {
	if (isDirty() && saveState !== "saving") pushUpdate();
}, AUTOSAVE_DELAY);

function saveNow() {
	autosave.cancel();
	if (!article) return;
	if (!isDirty() && saveState !== "error") {
		setStatus("saved");
		return;
	}
	return pushUpdate();
}

el.saveBtn.addEventListener("click", saveNow);

// Prévenir avant de quitter la page avec des modifications non enregistrées.
window.addEventListener("beforeunload", (event) => {
	if (article && (isDirty() || saveState === "saving")) {
		event.preventDefault();
		event.returnValue = "";
	}
});

// Onglet masqué : tentative d'enregistrement immédiate, même si la page se ferme.
document.addEventListener("visibilitychange", () => {
	if (document.visibilityState !== "hidden" || !article || !isDirty() || saveState === "saving") return;
	autosave.cancel();
	pushUpdate({}, { keepalive: true });
});

/* ══ Aperçu et statistiques ══ */

function renderPreview() {
	const markdown = el.editor.value;
	if (markdown.trim() === "") {
		el.preview.innerHTML = `<p class="preview-empty">${tr("ui.editor.preview_empty", "Nothing to preview yet.")}</p>`;
		translate();
		return;
	}
	const html = window.marked ? window.marked.parse(markdown, { gfm: true }) : `<pre>${escapeHtml(markdown)}</pre>`;
	el.preview.innerHTML = window.DOMPurify ? window.DOMPurify.sanitize(html) : html;
	for (const link of el.preview.querySelectorAll("a[href]")) {
		link.target = "_blank";
		link.rel = "noopener noreferrer";
	}
}

function updateStats() {
	const text = el.editor.value;
	const words = text.replace(/[#>*_`~|[\]()!-]/g, " ").split(/\s+/).filter(Boolean).length;
	el.stats.words.textContent = words.toLocaleString(document.documentElement.lang || undefined);
	el.stats.chars.textContent = text.length.toLocaleString(document.documentElement.lang || undefined);
	el.stats.lines.textContent = (text === "" ? 0 : text.split("\n").length).toLocaleString(document.documentElement.lang || undefined);
	el.stats.reading.textContent = String(Math.max(1, Math.ceil(words / 220)));
}

const schedulePreview = debounce(() => {
	renderPreview();
	updateStats();
}, 120);

el.editor.addEventListener("input", () => {
	schedulePreview();
	if (isDirty()) {
		if (saveState !== "dirty" && saveState !== "saving") setStatus("dirty");
		autosave();
	} else if (saveState === "dirty") {
		autosave.cancel();
		setStatus("saved");
	}
});

// Défilement synchronisé : l'aperçu suit l'éditeur en vue partagée.
el.editor.addEventListener("scroll", () => {
	if (el.main.dataset.view !== "split") return;
	const max = el.editor.scrollHeight - el.editor.clientHeight;
	const ratio = max > 0 ? el.editor.scrollTop / max : 0;
	el.previewPane.scrollTop = ratio * (el.previewPane.scrollHeight - el.previewPane.clientHeight);
});

/* ══ Mise en forme Markdown ══ */

function replaceRange(start, end, text, selStart = start + text.length, selEnd = selStart) {
	el.editor.focus();
	el.editor.setSelectionRange(start, end);
	// execCommand conserve l'historique d'annulation (Ctrl+Z) ; setRangeText sert de solution de repli.
	const done = typeof document.execCommand === "function" && document.execCommand("insertText", false, text);
	if (!done) {
		el.editor.setRangeText(text, start, end, "end");
		el.editor.dispatchEvent(new Event("input", { bubbles: true }));
	}
	el.editor.setSelectionRange(selStart, selEnd);
}

function wrap(before, after, placeholder) {
	const { selectionStart: s, selectionEnd: e, value: v } = el.editor;
	const selected = v.slice(s, e);
	// Deuxième appui : on retire la mise en forme.
	if (v.slice(s - before.length, s) === before && v.slice(e, e + after.length) === after) {
		replaceRange(s - before.length, e + after.length, selected, s - before.length, s - before.length + selected.length);
		return;
	}
	if (selected.startsWith(before) && selected.endsWith(after) && selected.length >= before.length + after.length) {
		const inner = selected.slice(before.length, selected.length - after.length);
		replaceRange(s, e, inner, s, s + inner.length);
		return;
	}
	const text = selected || placeholder;
	replaceRange(s, e, before + text + after, s + before.length, s + before.length + text.length);
}

function currentLines() {
	const { selectionStart: s, value: v } = el.editor;
	let e = el.editor.selectionEnd;
	if (e > s && v[e - 1] === "\n") e--; // sélection qui finit au début d'une ligne
	const start = v.lastIndexOf("\n", s - 1) + 1;
	let end = v.indexOf("\n", e);
	if (end === -1) end = v.length;
	return { start, end, lines: v.slice(start, end).split("\n") };
}

function prefixLines(prefix, { heading = false } = {}) {
	const { start, end, lines } = currentLines();
	const prefixAt = typeof prefix === "function" ? prefix : () => prefix;
	const allPrefixed = lines.every((line, i) => line.startsWith(prefixAt(i)));
	const out = lines
		.map((line, i) => {
			if (allPrefixed) return line.slice(prefixAt(i).length);
			const clean = heading ? line.replace(/^#{1,6}\s+/, "") : line;
			return prefixAt(i) + clean;
		})
		.join("\n");
	const single = lines.length === 1 && el.editor.selectionStart === el.editor.selectionEnd;
	replaceRange(start, end, out, single ? start + out.length : start, start + out.length);
}

function insertBlock(text, selectFrom = text.length, selectTo = selectFrom) {
	const { selectionStart: s, selectionEnd: e, value: v } = el.editor;
	const before = v.slice(0, s);
	const after = v.slice(e);
	const pre = before === "" || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
	const post = after === "" ? "\n" : after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
	const base = s + pre.length;
	replaceRange(s, e, pre + text + post, base + selectFrom, base + selectTo);
}

function insertLink({ image = false } = {}) {
	const { selectionStart: s, selectionEnd: e, value: v } = el.editor;
	const selected = v.slice(s, e);
	const bang = image ? "!" : "";
	if (/^https?:\/\/\S+$/.test(selected)) {
		const label = image ? "description" : "link text";
		const text = `${bang}[${label}](${selected})`;
		replaceRange(s, e, text, s + bang.length + 1, s + bang.length + 1 + label.length);
		return;
	}
	const label = selected || (image ? "description" : "link text");
	const text = `${bang}[${label}](https://)`;
	const urlStart = s + bang.length + label.length + 3;
	replaceRange(s, e, text, urlStart, urlStart + "https://".length);
}

const actions = {
	bold: () => wrap("**", "**", "bold text"),
	italic: () => wrap("_", "_", "italic text"),
	strike: () => wrap("~~", "~~", "text"),
	code: () => wrap("`", "`", "code"),
	h2: () => prefixLines("## ", { heading: true }),
	h3: () => prefixLines("### ", { heading: true }),
	ul: () => prefixLines("- "),
	ol: () => prefixLines((i) => `${i + 1}. `),
	task: () => prefixLines("- [ ] "),
	quote: () => prefixLines("> "),
	link: () => insertLink(),
	image: () => insertLink({ image: true }),
	codeblock: () => {
		const { selectionStart: s, selectionEnd: e, value: v } = el.editor;
		const inner = v.slice(s, e) || "code";
		insertBlock("```\n" + inner + "\n```", 4, 4 + inner.length);
	},
	table: () => {
		const table = "| Column 1 | Column 2 |\n| --- | --- |\n| Cell | Cell |";
		insertBlock(table, 2, 10);
	},
	hr: () => insertBlock("---"),
};

el.toolbar.addEventListener("mousedown", (event) => {
	// Garder la sélection de la zone de texte au clic.
	if (event.target.closest("[data-md]")) event.preventDefault();
});
el.toolbar.addEventListener("click", (event) => {
	const name = event.target.closest("[data-md]")?.dataset.md;
	if (name && article && actions[name]) actions[name]();
});

// Navigation au clavier dans la barre d'outils (flèches gauche/droite).
el.toolbar.addEventListener("keydown", (event) => {
	if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
	const buttons = [...el.toolbar.querySelectorAll("button")];
	const index = buttons.indexOf(document.activeElement);
	if (index === -1) return;
	event.preventDefault();
	const next =
		event.key === "Home" ? 0
		: event.key === "End" ? buttons.length - 1
		: (index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
	buttons[next].focus();
});

const LIST_ITEM = /^(\s*)([-*+] \[[ xX]\] |[-*+] |(\d+)([.)]) |> )/;

el.editor.addEventListener("keydown", (event) => {
	const mod = event.ctrlKey || event.metaKey;

	if (mod && !event.altKey) {
		const shortcut = { b: "bold", i: "italic", k: "link", e: "code" }[event.key.toLowerCase()];
		if (shortcut) {
			event.preventDefault();
			actions[shortcut]();
			return;
		}
	}

	if (event.isComposing) return;
	const { selectionStart: s, selectionEnd: e, value: v } = el.editor;
	const lineStart = v.lastIndexOf("\n", s - 1) + 1;
	const line = v.slice(lineStart, s);
	const match = line.match(LIST_ITEM);

	// Entrée dans une liste : nouvel élément ; sur un élément vide : fin de liste.
	if (event.key === "Enter" && !event.shiftKey && !mod && s === e && match) {
		event.preventDefault();
		if (line.trimEnd() === match[0].trimEnd()) {
			replaceRange(lineStart, s, "", lineStart);
			return;
		}
		const indent = match[1];
		const next = match[3]
			? `${indent}${Number(match[3]) + 1}${match[4]} `
			: indent + match[2].replace(/\[[xX]\]/, "[ ]");
		replaceRange(s, e, "\n" + next);
		return;
	}

	// Tab / Maj+Tab : indentation des éléments de liste. Ailleurs, Tab garde son rôle de navigation.
	if (event.key === "Tab" && !mod && match) {
		event.preventDefault();
		const fullEnd = v.indexOf("\n", s) === -1 ? v.length : v.indexOf("\n", s);
		const full = v.slice(lineStart, fullEnd);
		if (event.shiftKey) {
			const removed = full.match(/^( {1,2}|\t)/)?.[0].length ?? 0;
			if (removed) replaceRange(lineStart, fullEnd, full.slice(removed), Math.max(lineStart, s - removed));
		} else {
			replaceRange(lineStart, fullEnd, "  " + full, s + 2);
		}
	}
});

document.addEventListener("keydown", (event) => {
	if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
		event.preventDefault();
		saveNow();
	}
});

/* ══ Mode d'affichage ══ */

function setView(view, { persist = true } = {}) {
	if (!["write", "split", "preview"].includes(view)) view = "split";
	el.main.dataset.view = view;
	for (const btn of el.viewMode.querySelectorAll("[data-view]")) {
		const active = btn.dataset.view === view;
		btn.setAttribute("aria-checked", String(active));
		btn.tabIndex = active ? 0 : -1;
	}
	if (view === "preview") renderPreview();
	if (persist) {
		try {
			localStorage.setItem(VIEW_STORAGE_KEY, view);
		} catch {
			/* stockage indisponible : on garde la vue pour cette page seulement */
		}
	}
}

el.viewMode.addEventListener("click", (event) => {
	const view = event.target.closest("[data-view]")?.dataset.view;
	if (view) setView(view);
});
el.viewMode.addEventListener("keydown", (event) => {
	if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
	event.preventDefault();
	const views = ["write", "split", "preview"];
	const index = views.indexOf(el.main.dataset.view);
	const next = views[(index + (event.key === "ArrowRight" ? 1 : -1) + views.length) % views.length];
	setView(next);
	el.viewMode.querySelector(`[data-view="${next}"]`).focus();
});

try {
	setView(localStorage.getItem(VIEW_STORAGE_KEY) ?? "split", { persist: false });
} catch {
	setView("split", { persist: false });
}

/* ══ Publication ══ */

el.enabled.addEventListener("change", async () => {
	if (!article) return;
	autosave.cancel();
	const wanted = el.enabled.checked;
	el.enabled.disabled = true;
	const result = await pushUpdate({ enabled: wanted });
	el.enabled.disabled = false;
	if (!result.ok) {
		el.enabled.checked = article.enabled;
		notify.error();
		return;
	}
	renderHeader();
	toast(
		wanted
			? tr("ui.toast.article_published", "Article published on the wiki.")
			: tr("ui.toast.article_hidden", "Article hidden from the wiki."),
		{ type: "success" }
	);
});

/* ══ Paramètres : titre et catégorie ══ */

function fillCategorySelect() {
	const byLang = new Map();
	for (const c of [...categories].sort((a, b) => compareText(a.title, b.title))) {
		if (!byLang.has(c.lang)) byLang.set(c.lang, []);
		byLang.get(c.lang).push(c);
	}
	let html = `<option value="${escapeHtml(categoryKey(NONE_CATEGORY, NONE_CATEGORY))}" data-traduction="ui.category.none">No category</option>`;
	for (const lang of [...byLang.keys()].sort(compareText)) {
		html += `<optgroup label="${escapeHtml(lang)}">`;
		for (const c of byLang.get(lang)) {
			html += `<option value="${escapeHtml(categoryKey(c.title, c.lang))}">${escapeHtml(c.title)} (${escapeHtml(c.lang)})</option>`;
		}
		html += "</optgroup>";
	}
	el.selectCategory.innerHTML = html;
	el.selectCategory.value =
		article.category === NONE_CATEGORY
			? categoryKey(NONE_CATEGORY, NONE_CATEGORY)
			: categoryKey(article.category, article.lang);
}

function readSettings() {
	const { name, lang } = parseCategoryKey(el.selectCategory.value);
	return { title: el.newTitle.value.trim(), category: name, lang };
}

function validateSettings() {
	const next = readSettings();
	let message = "";
	if (next.title === "") {
		message = tr("ui.create.title_required", "The title can't be empty.");
	} else if (
		allArticles.some(
			(a) =>
				a.category === next.category &&
				a.lang === next.lang &&
				normalise(a.title) === normalise(next.title) &&
				!(a.title === article.title && a.category === article.category && a.lang === article.lang)
		)
	) {
		message = tr("ui.create.duplicate", "An article with this title already exists in this category.");
	}
	el.settingsHint.innerHTML = message;
	el.settingsHint.dataset.state = message ? "error" : "";
	el.newTitle.setAttribute("aria-invalid", message ? "true" : "false");
	translate();
	return !message;
}

el.settingsOpen.addEventListener("click", () => {
	if (!article) return;
	el.newTitle.value = article.title;
	fillCategorySelect();
	el.settingsHint.textContent = "";
	el.newTitle.setAttribute("aria-invalid", "false");
	translate();
	el.settings.showModal();
	el.newTitle.select();
});

el.newTitle.addEventListener("input", validateSettings);
el.selectCategory.addEventListener("change", validateSettings);
el.settings.addEventListener("click", (event) => {
	if (event.target === el.settings) el.settings.close();
});

el.settingsForm.addEventListener("submit", async (event) => {
	if (event.submitter?.value !== "apply") return; // « Annuler » ferme la boîte normalement
	event.preventDefault();
	if (!validateSettings()) return;

	const next = readSettings();
	if (next.title === article.title && next.category === article.category && next.lang === article.lang) {
		el.settings.close();
		return;
	}

	autosave.cancel();
	event.submitter.disabled = true;
	const result = await pushUpdate(next);
	event.submitter.disabled = false;
	if (!result.ok) {
		notify.error();
		return;
	}
	el.settings.close();
	await syncAfterRename();
	toast(tr("ui.toast.article_moved", "Title and category updated."), { type: "success" });
});

// Après un renommage, l'adresse doit suivre, sinon un rechargement renverrait à la liste.
async function syncAfterRename() {
	try {
		const [arts, cats] = await Promise.all([loadList("/api/v1/articles/all"), loadList("/api/v1/categories/all")]);
		allArticles = arts;
		categories = cats;
		const fresh = arts.find((a) => a.title === article.title && a.category === article.category && a.lang === article.lang);
		if (fresh) {
			article.title_urlized = fresh.title_urlized;
			article.category_urlized = fresh.category_urlized;
		} else {
			article.title_urlized = URLize(article.title);
			article.category_urlized = URLize(article.category);
		}
	} catch (error) {
		console.error("Rechargement après renommage impossible :", error);
		article.title_urlized = URLize(article.title);
		article.category_urlized = URLize(article.category);
	}
	history.replaceState(null, "", articleEditUrl(article));
	renderHeader();
}

el.deleteBtn.addEventListener("click", async () => {
	el.settings.close();
	const confirmed = await confirmDialog({
		bodyHtml: `<p>${tr("alert.delete.msg.are_u_sure_u_want_to_del", "Are you sure you want to delete:")}</p>
			<div class="modal-target">${escapeHtml(article.title)} <span class="badge badge-lang">${escapeHtml(article.lang)}</span></div>`,
		confirmHtml: tr("ui.delete.confirm_one", "Delete article"),
	});
	if (!confirmed) return;

	autosave.cancel();
	await queue;
	const result = await api("PUT", "/api/v1/articles/delete", {
		category: { name: article.category, lang: article.lang },
		title: article.title,
	});
	if (!result.ok) {
		notify.error();
		return;
	}
	savedContent = el.editor.value; // plus rien à protéger
	article = null;
	window.location.href = "/dashboard/articles";
});

/* ══ Démarrage ══ */

translate();
await load();
