import {
	api,
	bindSearchShortcut,
	bindSortHeaders,
	categoryEditUrl,
	categoryKey,
	compareText,
	confirmDialog,
	createSelection,
	debounce,
	emptyRow,
	escapeHtml,
	icons,
	loadList,
	normalise,
	notify,
	readParams,
	runSequential,
	skeletonRows,
	switchHtml,
	toast,
	tr,
	translate,
	URLize,
	wikiCategoryUrl,
	writeParams,
} from "/public/ui.js";

const COLSPAN = 6;

const el = {
	total: document.getElementById("categories-total"),
	form: document.getElementById("category-create-form"),
	createLang: document.getElementById("category-create-lang"),
	createTitle: document.getElementById("category-create-title"),
	createSubmit: document.getElementById("category-create-submit"),
	createHint: document.getElementById("category-create-hint"),
	search: document.getElementById("categories-search"),
	filterLang: document.getElementById("categories-filter-lang"),
	filterState: document.getElementById("categories-filter-state"),
	reset: document.getElementById("categories-reset"),
	refresh: document.getElementById("categories-refresh"),
	bulk: document.getElementById("categories-bulk"),
	bulkCount: document.getElementById("categories-bulk-count"),
	table: document.getElementById("categories-table"),
	tbody: document.getElementById("categories-list-holder"),
	summary: document.getElementById("categories-summary"),
};

el.refresh.innerHTML = icons.refresh;
el.bulk.querySelector('[data-bulk="clear"]').innerHTML = icons.close;
for (const btn of el.table.querySelectorAll(".sort-btn")) btn.insertAdjacentHTML("beforeend", icons.sort);

let langs = [];
let categories = [];
let byKey = new Map();
let loaded = false;

const params = readParams();
const state = {
	q: params.get("q") ?? "",
	lang: params.get("lang") ?? "",
	status: params.get("state") ?? "",
	sort: params.get("sort") ?? "title",
	dir: params.get("dir") === "desc" ? "desc" : "asc",
};
el.search.value = state.q;
el.filterState.value = state.status;

const keyOf = (c) => categoryKey(c.title, c.lang);
const articleCount = (c) => Number(c.articles_nb) || 0;



async function loadAll() {
	el.refresh.classList.add("is-spinning");
	const [cats, langList] = await Promise.allSettled([
		loadList("/api/v1/categories/all"),
		loadList("/api/v1/categories/get-langs"),
	]);
	el.refresh.classList.remove("is-spinning");

	if (cats.status === "rejected" || langList.status === "rejected") {
		console.error("Erreur lors du chargement :", cats.reason ?? langList.reason);
		el.tbody.innerHTML = emptyRow(
			COLSPAN,
			`<strong>${tr("ui.load_error.categories", "Unable to load categories")}</strong>
			<button type="button" class="btn btn-ghost btn-sm" data-action="retry">${tr("ui.retry", "Retry")}</button>`
		);
		translate();
		return false;
	}

	categories = cats.value;
	langs = langList.value;
	byKey = new Map(categories.map((c) => [keyOf(c), c]));
	for (const c of categories) c._search = normalise(c.title);

	loaded = true;
	el.total.textContent = String(categories.length);
	fillLangSelects();
	selection.retain(new Set(byKey.keys()));
	render();
	return true;
}

function langLabel(code) {
	const found = langs.find((l) => l.lang.code === code);
	return found ? `${found.lang.name} (${code})` : code;
}

function fillLangSelects() {
	const options = [...langs]
		.sort((a, b) => compareText(a.lang.name, b.lang.name))
		.map((l) => `<option value="${escapeHtml(l.lang.code)}">${escapeHtml(l.lang.name)} (${escapeHtml(l.lang.code)})</option>`)
		.join("");

	const previousCreate = el.createLang.value;
	el.createLang.innerHTML =
		`<option value="" disabled data-traduction="dashboard.categories.select_lang">Select lang</option>` + options;
	el.createLang.value = langs.some((l) => l.lang.code === previousCreate) ? previousCreate : "";

	el.filterLang.innerHTML = `<option value="" data-traduction="ui.filter.all_langs">All languages</option>` + options;
	if (!langs.some((l) => l.lang.code === state.lang) && !categories.some((c) => c.lang === state.lang)) state.lang = "";
	el.filterLang.value = state.lang;
	translate();
}



function getVisible() {
	const needle = normalise(state.q);
	const rows = categories.filter((c) => {
		if (needle && !c._search.includes(needle)) return false;
		if (state.lang && c.lang !== state.lang) return false;
		if (state.status === "enabled" && !c.enabled) return false;
		if (state.status === "disabled" && c.enabled) return false;
		if (state.status === "empty" && articleCount(c) > 0) return false;
		return true;
	});
	const factor = state.dir === "asc" ? 1 : -1;
	const sorters = {
		title: (a, b) => compareText(a.title, b.title) || compareText(a.lang, b.lang),
		lang: (a, b) => compareText(a.lang, b.lang) || compareText(a.title, b.title),
		articles: (a, b) => articleCount(a) - articleCount(b) || compareText(a.title, b.title),
		enabled: (a, b) => Number(b.enabled) - Number(a.enabled) || compareText(a.title, b.title),
	};
	return rows.sort((a, b) => factor * (sorters[state.sort] ?? sorters.title)(a, b));
}

const hasFilters = () => Boolean(state.q || state.lang || state.status);



function rowHtml(c) {
	const key = escapeHtml(keyOf(c));
	const title = escapeHtml(c.title);
	const count = articleCount(c);
	const articlesHref = `/dashboard/articles?${new URLSearchParams({ lang: c.lang, category: c.title_urlized })}`;
	return `
		<tr data-key="${key}" class="${selection.has(keyOf(c)) ? "is-selected" : ""}">
			<td class="col-check">
				<input type="checkbox" data-type="select" value="${key}" ${selection.has(keyOf(c)) ? "checked" : ""} aria-label="Select ${title}">
			</td>
			<td>
				<div class="cell-title">
					<a class="link" href="${escapeHtml(categoryEditUrl(c))}">${title}</a>
				</div>
			</td>
			<td class="col-narrow"><span class="badge badge-lang" title="${escapeHtml(langLabel(c.lang))}">${escapeHtml(c.lang)}</span></td>
			<td class="col-num col-narrow">
				<a class="link link-accent count-link ${count === 0 ? "is-zero" : ""}" href="${escapeHtml(articlesHref)}" aria-label="${count} articles in ${title}">${count}</a>
			</td>
			<td class="col-narrow">${switchHtml({ checked: c.enabled, label: `Publish ${c.title}` })}</td>
			<td class="col-actions">
				<div class="row-actions">
					<a class="btn-icon" href="${escapeHtml(categoryEditUrl(c))}" aria-label="Edit ${title}" title="Edit">${icons.pen}</a>
					<a class="btn-icon" href="${escapeHtml(wikiCategoryUrl(c))}" target="_blank" rel="noopener" aria-label="View ${title} on the wiki" title="View on the wiki">${icons.external}</a>
					<button type="button" class="btn-icon is-danger" data-action="delete" aria-label="Delete ${title}" title="Delete">${icons.trash}</button>
				</div>
			</td>
		</tr>`;
}

function render() {
	if (!loaded) return;

	const active = document.activeElement;
	const focusRow = active?.closest?.("tr[data-key]")?.dataset.key;
	const focusType = active?.dataset?.type ?? active?.dataset?.action;

	const rows = getVisible();
	if (categories.length === 0) {
		el.tbody.innerHTML = emptyRow(
			COLSPAN,
			`<strong>${tr("ui.empty.categories", "No categories yet")}</strong>
			<span>${tr("ui.empty.categories_hint", "Create a category before writing articles.")}</span>`
		);
	} else if (rows.length === 0) {
		el.tbody.innerHTML = emptyRow(
			COLSPAN,
			`<strong>${tr("ui.empty.no_match", "No result matches these filters")}</strong>
			<button type="button" class="btn btn-ghost btn-sm" data-action="reset">${tr("ui.filter.reset", "Reset filters")}</button>`
		);
	} else {
		el.tbody.innerHTML = rows.map(rowHtml).join("");
	}

	el.summary.innerHTML =
		rows.length === categories.length
			? `<strong>${categories.length}</strong> ${tr("ui.summary.categories", "categories")}`
			: `<strong>${rows.length}</strong> ${tr("ui.summary.of", "of")} ${categories.length} ${tr("ui.summary.categories", "categories")}`;
	el.reset.hidden = !hasFilters();

	writeParams({
		q: state.q,
		lang: state.lang,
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
	if (action === "delete") return deleteCategories(targets);

	const enabled = action === "enable";
	const todo = targets.filter((c) => c.enabled !== enabled);
	const { succeeded, failed } = await runSequential(todo, (c) => setEnabled(c, enabled));
	toast(
		`<strong>${succeeded}</strong> ${tr("ui.toast.bulk_categories_done", "category(ies) updated.")}` +
			(failed ? ` <strong>${failed}</strong> ${tr("ui.toast.bulk_failed", "failed.")}` : ""),
		{ type: failed ? "error" : "success" }
	);
	selection.clear();
	render();
});



async function setEnabled(c, enabled) {
	const result = await api("PUT", "/api/v1/categories/modify", {
		title: c.title,
		prev_title: c.title,
		lang: c.lang,
		prev_lang: c.lang,
		enabled,
		prev_enabled: c.enabled,
	});
	if (result.ok) c.enabled = enabled;
	return result;
}

el.tbody.addEventListener("change", async (event) => {
	if (event.target.dataset.type !== "enabled") return;
	const row = event.target.closest("tr[data-key]");
	const category = byKey.get(row?.dataset.key);
	if (!category) return;

	const input = event.target;
	row.classList.add("is-pending");
	input.disabled = true;
	const result = await setEnabled(category, input.checked);
	input.disabled = false;
	row.classList.remove("is-pending");
	if (!result.ok) {
		input.checked = category.enabled;
		notify.error();
		return;
	}
	if (state.status) render();
	else input.focus();
});

el.tbody.addEventListener("click", (event) => {
	const action = event.target.closest("[data-action]")?.dataset.action;
	if (action === "reset") return resetFilters();
	if (action === "retry") return loadAll();
	if (action === "delete") {
		const category = byKey.get(event.target.closest("tr[data-key]")?.dataset.key);
		if (category) deleteCategories([category]);
	}
});

async function deleteCategories(list) {
	if (list.length === 0) return;
	const linkedArticles = list.reduce((sum, c) => sum + articleCount(c), 0);

	const bodyHtml =
		(list.length === 1
			? `<p>${tr("alert.delete.msg.are_u_sure_u_want_to_del", "Are you sure you want to delete:")}</p>
			   <div class="modal-target">${escapeHtml(list[0].title)} <span class="badge badge-lang">${escapeHtml(list[0].lang)}</span></div>`
			: `<p>${tr("ui.delete.many_categories", "The following categories will be permanently deleted:")}</p>
			   <ul class="modal-list">${list.map((c) => `<li>${escapeHtml(c.title)} <span class="muted">(${escapeHtml(c.lang)})</span></li>`).join("")}</ul>`) +
		(linkedArticles > 0
			? `<p class="modal-warning"><strong>${linkedArticles}</strong> ${tr("ui.delete.linked_articles", "article(s) belong to this selection. Check what happens to them before confirming.")}</p>`
			: "");

	const confirmed = await confirmDialog({
		bodyHtml,
		confirmHtml:
			list.length === 1
				? tr("ui.delete.confirm_category", "Delete category")
				: `${tr("ui.delete.confirm_many", "Delete")} ${list.length}`,
	});
	if (!confirmed) return;

	const { succeeded, failed } = await runSequential(list, (c) =>
		api("PUT", "/api/v1/categories/delete", { title: c.title, lang: c.lang })
	);
	toast(
		`<strong>${succeeded}</strong> ${tr("ui.toast.deleted", "deleted.")}` +
			(failed ? ` <strong>${failed}</strong> ${tr("ui.toast.bulk_failed", "failed.")}` : ""),
		{ type: failed ? "error" : "success", duration: failed ? 7000 : 4500 }
	);
	selection.clear();
	await loadAll();
}



function validateCreate({ showEmpty = false } = {}) {
	const lang = el.createLang.value;
	const title = el.createTitle.value.trim();
	let message = "";

	if (lang && title) {
		if (categories.some((c) => c.lang === lang && normalise(c.title) === normalise(title))) {
			message = tr("ui.create.duplicate_category", "This category already exists in this language.");
		} else if (URLize(title).replace(/_/g, "") === "") {
			message = tr("ui.create.invalid_title", "The title needs at least one letter or digit.");
		}
	} else if (showEmpty) {
		message = !lang
			? tr("ui.create.pick_lang", "Pick a language first.")
			: tr("ui.create.title_required", "The title can't be empty.");
	}

	el.createHint.innerHTML = message;
	el.createHint.dataset.state = message ? "error" : "";
	el.createTitle.setAttribute("aria-invalid", message && title ? "true" : "false");
	translate();
	return !message && Boolean(lang && title);
}

el.createTitle.addEventListener("input", () => validateCreate());
el.createLang.addEventListener("change", () => validateCreate());

el.form.addEventListener("submit", async (event) => {
	event.preventDefault();
	if (!validateCreate({ showEmpty: true })) {
		(el.createLang.value ? el.createTitle : el.createLang).focus();
		return;
	}
	const lang = el.createLang.value;
	const title = el.createTitle.value.trim();

	el.createSubmit.disabled = true;
	const result = await api("POST", "/api/v1/categories/publish", { title, lang, enabled: false });
	el.createSubmit.disabled = false;
	if (!result.ok) {
		notify.error();
		return;
	}

	el.createTitle.value = "";
	await loadAll();
	const created = categories.find((c) => c.title === title && c.lang === lang);
	toast(`<strong>${escapeHtml(title)}</strong> ${tr("ui.toast.created", "created (hidden).")}`, {
		type: "success",
		duration: 8000,
		action: created ? { html: tr("ui.toast.open", "Open"), href: categoryEditUrl(created) } : null,
	});
	el.createTitle.focus();
});



el.search.addEventListener(
	"input",
	debounce(() => {
		state.q = el.search.value;
		render();
	}, 120)
);
bindSearchShortcut(el.search);

el.filterLang.addEventListener("change", () => {
	state.lang = el.filterLang.value;
	render();
});
el.filterState.addEventListener("change", () => {
	state.status = el.filterState.value;
	render();
});

function resetFilters() {
	Object.assign(state, { q: "", lang: "", status: "" });
	el.search.value = "";
	el.filterLang.value = "";
	el.filterState.value = "";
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
