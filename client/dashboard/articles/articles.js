import {
	NONE_CATEGORY,
	api,
	articleEditUrl,
	bindSearchShortcut,
	bindSortHeaders,
	categoryKey,
	compareText,
	confirmDialog,
	createSelection,
	debounce,
	emptyRow,
	escapeHtml,
	icons,
	isEmptyContent,
	loadList,
	normalise,
	notify,
	parseCategoryKey,
	readParams,
	runSequential,
	skeletonRows,
	switchHtml,
	toast,
	tr,
	translate,
	URLize,
	wikiArticleUrl,
	writeParams,
} from "/public/ui.js";

const COLSPAN = 6;

const el = {
	total: document.getElementById("articles-total"),
	form: document.getElementById("article-create-form"),
	createCategory: document.getElementById("article-create-category"),
	createTitle: document.getElementById("article-create-title"),
	createSubmit: document.getElementById("article-create-submit"),
	createHint: document.getElementById("article-create-hint"),
	search: document.getElementById("articles-search"),
	filterLang: document.getElementById("articles-filter-lang"),
	filterCategory: document.getElementById("articles-filter-category"),
	filterState: document.getElementById("articles-filter-state"),
	reset: document.getElementById("articles-reset"),
	refresh: document.getElementById("articles-refresh"),
	bulk: document.getElementById("articles-bulk"),
	bulkCount: document.getElementById("articles-bulk-count"),
	table: document.getElementById("articles-table"),
	tbody: document.getElementById("articles-list-holder"),
	summary: document.getElementById("articles-summary"),
};

el.refresh.innerHTML = icons.refresh;
el.bulk.querySelector('[data-bulk="clear"]').innerHTML = icons.close;
for (const btn of el.table.querySelectorAll(".sort-btn")) btn.insertAdjacentHTML("beforeend", icons.sort);

let categories = [];
let articles = [];
let langNames = new Map();
let byKey = new Map();
let loaded = false;



const params = readParams();
const state = {
	q: params.get("q") ?? "",
	lang: params.get("lang") ?? "",
	category: "",
	status: params.get("state") ?? "",
	sort: params.get("sort") ?? "title",
	dir: params.get("dir") === "desc" ? "desc" : "asc",
};
const pendingCategoryParam = params.get("category");

el.search.value = state.q;
el.filterState.value = state.status;



const articleKey = (a) => JSON.stringify([a.lang, a.category, a.title]);
const articleCategoryKey = (a) =>
	a.category === NONE_CATEGORY ? categoryKey(NONE_CATEGORY, NONE_CATEGORY) : categoryKey(a.category, a.lang);



async function loadAll() {
	el.refresh.classList.add("is-spinning");
	const [cats, arts, langs] = await Promise.allSettled([
		loadList("/api/v1/categories/all"),
		loadList("/api/v1/articles/all"),
		loadList("/api/v1/categories/get-langs"),
	]);
	el.refresh.classList.remove("is-spinning");

	if (cats.status === "rejected" || arts.status === "rejected") {
		console.error("Erreur lors du chargement :", cats.reason ?? arts.reason);
		el.tbody.innerHTML = emptyRow(
			COLSPAN,
			`<strong>${tr("ui.load_error.title", "Unable to load articles")}</strong>
			<button type="button" class="btn btn-ghost btn-sm" data-action="retry">${tr("ui.retry", "Retry")}</button>`
		);
		translate();
		return false;
	}

	categories = cats.value;
	articles = arts.value;
	if (langs.status === "fulfilled") {
		langNames = new Map(langs.value.map((l) => [l.lang.code, l.lang.name]));
	}

	byKey = new Map();
	for (const a of articles) {
		a._key = articleKey(a);
		a._search = normalise(`${a.title} ${a.category} ${a.content ?? ""}`);
		byKey.set(a._key, a);
	}

	loaded = true;
	el.total.textContent = String(articles.length);
	fillCategorySelects();
	selection.retain(new Set(byKey.keys()));
	render();
	return true;
}



function langLabel(code) {
	const name = langNames.get(code);
	return name ? `${name} (${code})` : code;
}

function groupedCategoryOptions({ includeNone }) {
	const byLang = new Map();
	for (const c of [...categories].sort((a, b) => compareText(a.title, b.title))) {
		if (!byLang.has(c.lang)) byLang.set(c.lang, []);
		byLang.get(c.lang).push(c);
	}
	let html = includeNone
		? `<option value="${escapeHtml(categoryKey(NONE_CATEGORY, NONE_CATEGORY))}" data-traduction="ui.category.none">No category</option>`
		: "";
	for (const lang of [...byLang.keys()].sort(compareText)) {
		html += `<optgroup label="${escapeHtml(langLabel(lang))}">`;
		for (const c of byLang.get(lang)) {
			html += `<option value="${escapeHtml(categoryKey(c.title, c.lang))}">${escapeHtml(c.title)}</option>`;
		}
		html += "</optgroup>";
	}
	return html;
}

function fillCategorySelects() {
	const previousCreate = el.createCategory.value;
	el.createCategory.innerHTML =
		`<option value="" disabled data-traduction="dashboard.articles.select_category">Select category</option>` +
		groupedCategoryOptions({ includeNone: false });
	el.createCategory.value = [...el.createCategory.options].some((o) => o.value === previousCreate) ? previousCreate : "";

	const langs = new Set([...categories.map((c) => c.lang), ...articles.map((a) => a.lang)]);
	langs.delete(NONE_CATEGORY);
	el.filterLang.innerHTML =
		`<option value="" data-traduction="ui.filter.all_langs">All languages</option>` +
		[...langs]
			.sort(compareText)
			.map((code) => `<option value="${escapeHtml(code)}">${escapeHtml(langLabel(code))}</option>`)
			.join("");
	if (!langs.has(state.lang)) state.lang = "";
	el.filterLang.value = state.lang;

	if (pendingCategoryParam !== null && !state.category) {
		if (pendingCategoryParam === NONE_CATEGORY) {
			state.category = categoryKey(NONE_CATEGORY, NONE_CATEGORY);
		} else {
			const match = categories.find(
				(c) => c.title_urlized === pendingCategoryParam && (!state.lang || c.lang === state.lang)
			);
			if (match) state.category = categoryKey(match.title, match.lang);
		}
	}
	fillCategoryFilter();
	translate();
}

function fillCategoryFilter() {
	const list = categories
		.filter((c) => !state.lang || c.lang === state.lang)
		.sort((a, b) => compareText(a.title, b.title) || compareText(a.lang, b.lang));
	el.filterCategory.innerHTML =
		`<option value="" data-traduction="ui.filter.all_categories">All categories</option>` +
		(state.lang
			? ""
			: `<option value="${escapeHtml(categoryKey(NONE_CATEGORY, NONE_CATEGORY))}" data-traduction="ui.category.none">No category</option>`) +
		list
			.map(
				(c) =>
					`<option value="${escapeHtml(categoryKey(c.title, c.lang))}">${escapeHtml(c.title)}${state.lang ? "" : ` (${escapeHtml(c.lang)})`}</option>`
			)
			.join("");
	const exists = [...el.filterCategory.options].some((o) => o.value === state.category);
	if (!exists) state.category = "";
	el.filterCategory.value = state.category;
}



function getVisible() {
	const needle = normalise(state.q);
	const rows = articles.filter((a) => {
		if (needle && !a._search.includes(needle)) return false;
		if (state.lang && a.lang !== state.lang) return false;
		if (state.category && articleCategoryKey(a) !== state.category) return false;
		if (state.status === "enabled" && !a.enabled) return false;
		if (state.status === "disabled" && a.enabled) return false;
		if (state.status === "empty" && !isEmptyContent(a.content)) return false;
		return true;
	});

	const factor = state.dir === "asc" ? 1 : -1;
	const sorters = {
		title: (a, b) => compareText(a.title, b.title),
		lang: (a, b) => compareText(a.lang, b.lang) || compareText(a.title, b.title),
		category: (a, b) => compareText(a.category, b.category) || compareText(a.title, b.title),
		enabled: (a, b) => Number(b.enabled) - Number(a.enabled) || compareText(a.title, b.title),
	};
	return rows.sort((a, b) => factor * (sorters[state.sort] ?? sorters.title)(a, b));
}

function hasFilters() {
	return Boolean(state.q || state.lang || state.category || state.status);
}



function rowHtml(a) {
	const key = escapeHtml(a._key);
	const title = escapeHtml(a.title);
	const noCategory = a.category === NONE_CATEGORY;
	return `
		<tr data-key="${key}" class="${selection.has(a._key) ? "is-selected" : ""}">
			<td class="col-check">
				<input type="checkbox" data-type="select" value="${key}" ${selection.has(a._key) ? "checked" : ""} aria-label="Select ${title}">
			</td>
			<td>
				<div class="cell-title">
					<a class="link" href="${escapeHtml(articleEditUrl(a))}">${title}</a>
					${isEmptyContent(a.content) ? `<span class="badge badge-warning">${tr("ui.badge.empty", "Empty")}</span>` : ""}
					${noCategory ? `<span class="badge badge-danger">${tr("ui.badge.no_category", "No category")}</span>` : ""}
				</div>
			</td>
			<td class="col-narrow"><span class="badge badge-lang">${escapeHtml(a.lang)}</span></td>
			<td class="hide-sm">
				<select class="select" data-type="category" data-value="${escapeHtml(articleCategoryKey(a))}" aria-label="Category of ${title}">${categoryOptionsCache}</select>
			</td>
			<td class="col-narrow">${switchHtml({ checked: a.enabled, label: `Publish ${a.title}` })}</td>
			<td class="col-actions">
				<div class="row-actions">
					<a class="btn-icon" href="${escapeHtml(articleEditUrl(a))}" aria-label="Edit ${title}" title="Edit">${icons.pen}</a>
					${
						noCategory
							? ""
							: `<a class="btn-icon" href="${escapeHtml(wikiArticleUrl(a))}" target="_blank" rel="noopener" aria-label="View ${title} on the wiki" title="View on the wiki">${icons.external}</a>`
					}
					<button type="button" class="btn-icon is-danger" data-action="delete" aria-label="Delete ${title}" title="Delete">${icons.trash}</button>
				</div>
			</td>
		</tr>`;
}

let categoryOptionsCache = "";

function render() {
	if (!loaded) return;

	const active = document.activeElement;
	const focusRow = active?.closest?.("tr[data-key]")?.dataset.key;
	const focusType = active?.dataset?.type ?? active?.dataset?.action;

	const rows = getVisible();
	categoryOptionsCache = groupedCategoryOptions({ includeNone: true });

	if (articles.length === 0) {
		el.tbody.innerHTML = emptyRow(
			COLSPAN,
			`<strong>${tr("ui.empty.articles", "No articles yet")}</strong>
			<span>${tr("ui.empty.articles_hint", "Create your first article with the form above.")}</span>`
		);
	} else if (rows.length === 0) {
		el.tbody.innerHTML = emptyRow(
			COLSPAN,
			`<strong>${tr("ui.empty.no_match", "No result matches these filters")}</strong>
			<button type="button" class="btn btn-ghost btn-sm" data-action="reset">${tr("ui.filter.reset", "Reset filters")}</button>`
		);
	} else {
		el.tbody.innerHTML = rows.map(rowHtml).join("");
		for (const select of el.tbody.querySelectorAll('select[data-type="category"]')) select.value = select.dataset.value;
	}

	el.summary.innerHTML =
		rows.length === articles.length
			? `<strong>${articles.length}</strong> ${tr("ui.summary.articles", "articles")}`
			: `<strong>${rows.length}</strong> ${tr("ui.summary.of", "of")} ${articles.length} ${tr("ui.summary.articles", "articles")}`;
	el.reset.hidden = !hasFilters();

	writeParams({
		q: state.q,
		lang: state.lang,
		category: state.category ? categoryParam(state.category) : "",
		state: state.status,
		sort: state.sort === "title" ? "" : state.sort,
		dir: state.dir === "asc" ? "" : state.dir,
	});

	selection.sync();
	translate();

	if (focusRow && focusType) {
		const row = el.tbody.querySelector(`tr[data-key="${CSS.escape(focusRow)}"]`);
		row?.querySelector(`[data-type="${focusType}"], [data-action="${focusType}"]`)?.focus();
	}
}

function categoryParam(key) {
	const { name, lang } = parseCategoryKey(key);
	if (name === NONE_CATEGORY) return NONE_CATEGORY;
	return categories.find((c) => c.title === name && c.lang === lang)?.title_urlized ?? URLize(name);
}



const selection = createSelection({
	table: el.table,
	bar: el.bulk,
	countEl: el.bulkCount,
	onChange() {
		for (const row of el.tbody.querySelectorAll("tr[data-key]")) {
			row.classList.toggle("is-selected", selection?.has(row.dataset.key) ?? false);
		}
	},
});

el.bulk.addEventListener("click", async (event) => {
	const action = event.target.closest("[data-bulk]")?.dataset.bulk;
	if (!action) return;
	const targets = selection.keys().map((k) => byKey.get(k)).filter(Boolean);

	if (action === "clear") return selection.clear();
	if (action === "delete") return deleteArticles(targets);

	const enabled = action === "enable";
	const todo = targets.filter((a) => a.enabled !== enabled);
	const { succeeded, failed } = await runSequential(todo, (a) => updateArticle(a, { enabled }));
	reportBulk(succeeded, failed);
	selection.clear();
	render();
});

function reportBulk(succeeded, failed) {
	if (failed === 0) {
		toast(`<strong>${succeeded}</strong> ${tr("ui.toast.bulk_done", "article(s) updated.")}`, { type: "success" });
	} else {
		toast(
			`<strong>${succeeded}</strong> ${tr("ui.toast.bulk_done", "article(s) updated.")} <strong>${failed}</strong> ${tr("ui.toast.bulk_failed", "failed.")}`,
			{ type: "error", duration: 7000 }
		);
	}
}



function modifyBody(a, changes = {}) {
	const next = { category: a.category, lang: a.lang, title: a.title, enabled: a.enabled, ...changes };
	return {
		category: { name: next.category, lang: next.lang },
		prev_category: { name: a.category, lang: a.lang },
		title: next.title,
		prev_title: a.title,
		content: a.content,
		enabled: next.enabled,
		prev_enabled: a.enabled,
	};
}

async function updateArticle(a, changes) {
	const result = await api("PUT", "/api/v1/articles/modify", modifyBody(a, changes));
	if (result.ok && "enabled" in changes) a.enabled = changes.enabled;
	return result;
}

el.tbody.addEventListener("change", async (event) => {
	const row = event.target.closest("tr[data-key]");
	const article = row && byKey.get(row.dataset.key);
	if (!article) return;

	if (event.target.dataset.type === "enabled") {
		const input = event.target;
		row.classList.add("is-pending");
		input.disabled = true;
		const result = await updateArticle(article, { enabled: input.checked });
		input.disabled = false;
		row.classList.remove("is-pending");
		if (!result.ok) {
			input.checked = article.enabled;
			notify.error();
			return;
		}
		if (state.status) render();
		else input.focus();
	}

	if (event.target.dataset.type === "category") {
		const select = event.target;
		const { name, lang } = parseCategoryKey(select.value);
		row.classList.add("is-pending");
		select.disabled = true;
		const result = await updateArticle(article, { category: name, lang });
		if (!result.ok) {
			select.disabled = false;
			row.classList.remove("is-pending");
			select.value = articleCategoryKey(article);
			notify.error();
			return;
		}
		toast(`${escapeHtml(article.title)} → <strong>${escapeHtml(name)}</strong> (${escapeHtml(lang)})`, { type: "success" });
		await loadAll();
	}
});

el.tbody.addEventListener("click", (event) => {
	const action = event.target.closest("[data-action]")?.dataset.action;
	if (action === "reset") return resetFilters();
	if (action === "retry") return loadAll();
	if (action === "delete") {
		const article = byKey.get(event.target.closest("tr[data-key]")?.dataset.key);
		if (article) deleteArticles([article]);
	}
});

async function deleteArticles(list) {
	if (list.length === 0) return;
	const bodyHtml =
		list.length === 1
			? `<p>${tr("alert.delete.msg.are_u_sure_u_want_to_del", "Are you sure you want to delete:")}</p>
			   <div class="modal-target">${escapeHtml(list[0].title)} <span class="badge badge-lang">${escapeHtml(list[0].lang)}</span></div>`
			: `<p>${tr("ui.delete.many", "The following articles will be permanently deleted:")}</p>
			   <ul class="modal-list">${list.map((a) => `<li>${escapeHtml(a.title)} <span class="muted">(${escapeHtml(a.lang)})</span></li>`).join("")}</ul>`;

	const confirmed = await confirmDialog({
		bodyHtml,
		confirmHtml:
			list.length === 1
				? tr("ui.delete.confirm_one", "Delete article")
				: `${tr("ui.delete.confirm_many", "Delete")} ${list.length}`,
	});
	if (!confirmed) return;

	const { succeeded, failed } = await runSequential(list, (a) =>
		api("PUT", "/api/v1/articles/delete", {
			category: { name: a.category, lang: a.lang },
			title: a.title,
		})
	);
	if (failed === 0) {
		toast(`<strong>${succeeded}</strong> ${tr("ui.toast.deleted", "deleted.")}`, { type: "success" });
	} else {
		toast(
			`<strong>${succeeded}</strong> ${tr("ui.toast.deleted", "deleted.")} <strong>${failed}</strong> ${tr("ui.toast.bulk_failed", "failed.")}`,
			{ type: "error", duration: 7000 }
		);
	}
	selection.clear();
	await loadAll();
}



function validateCreate({ showEmpty = false } = {}) {
	const key = el.createCategory.value;
	const title = el.createTitle.value.trim();
	let message = "";

	if (key && title) {
		const { name, lang } = parseCategoryKey(key);
		const duplicate = articles.some(
			(a) => a.category === name && a.lang === lang && normalise(a.title) === normalise(title)
		);
		if (duplicate) message = tr("ui.create.duplicate", "An article with this title already exists in this category.");
	} else if (showEmpty) {
		message = !key
			? tr("ui.create.pick_category", "Pick a category first.")
			: tr("ui.create.title_required", "The title can't be empty.");
	}

	el.createHint.innerHTML = message;
	el.createHint.dataset.state = message ? "error" : "";
	el.createTitle.setAttribute("aria-invalid", message && title ? "true" : "false");
	translate();
	return !message && Boolean(key && title);
}

el.createTitle.addEventListener("input", () => validateCreate());
el.createCategory.addEventListener("change", () => validateCreate());

el.form.addEventListener("submit", async (event) => {
	event.preventDefault();
	if (!validateCreate({ showEmpty: true })) {
		(el.createCategory.value ? el.createTitle : el.createCategory).focus();
		return;
	}

	const { name, lang } = parseCategoryKey(el.createCategory.value);
	const title = el.createTitle.value.trim();

	el.createSubmit.disabled = true;
	const result = await api("POST", "/api/v1/articles/publish", {
		category: { name, lang },
		title,
		content: "",
		enabled: false,
	});
	el.createSubmit.disabled = false;

	if (!result.ok) {
		notify.error();
		return;
	}

	el.createTitle.value = "";
	el.createHint.textContent = "";
	await loadAll();

	const created = articles.find((a) => a.title === title && a.category === name && a.lang === lang);
	const href = created
		? articleEditUrl(created)
		: articleEditUrl({ category_urlized: URLize(name), title_urlized: URLize(title), lang });
	toast(`<strong>${escapeHtml(title)}</strong> ${tr("ui.toast.created", "created (hidden).")}`, {
		type: "success",
		duration: 8000,
		action: { html: tr("ui.toast.open_editor", "Open editor"), href },
	});
	el.createTitle.focus();
});



const onSearch = debounce(() => {
	state.q = el.search.value;
	render();
}, 120);
el.search.addEventListener("input", onSearch);
bindSearchShortcut(el.search);

el.filterLang.addEventListener("change", () => {
	state.lang = el.filterLang.value;
	fillCategoryFilter();
	translate();
	render();
});

el.filterCategory.addEventListener("change", () => {
	state.category = el.filterCategory.value;
	if (state.category) {
		const { name, lang } = parseCategoryKey(state.category);
		if (name !== NONE_CATEGORY && state.lang !== lang) {
			state.lang = lang;
			el.filterLang.value = lang;
			fillCategoryFilter();
			el.filterCategory.value = state.category;
			translate();
		}
	}
	render();
});

el.filterState.addEventListener("change", () => {
	state.status = el.filterState.value;
	render();
});

function resetFilters() {
	Object.assign(state, { q: "", lang: "", category: "", status: "" });
	el.search.value = "";
	el.filterLang.value = "";
	el.filterState.value = "";
	fillCategoryFilter();
	translate();
	render();
	el.search.focus();
}
el.reset.addEventListener("click", resetFilters);

el.refresh.addEventListener("click", () => loadAll());

bindSortHeaders(el.table, state, render);



el.tbody.innerHTML = skeletonRows(COLSPAN);
translate();
if (!(await loadAll())) notify.loadError();

if (window.location.hash === `#${el.createTitle.id}`) {
	(el.createTitle.form.querySelector("select:invalid, select") ?? el.createTitle).focus();
}
