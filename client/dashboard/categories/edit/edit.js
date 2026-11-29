import {
	api,
	articleEditUrl,
	categoryEditUrl,
	compareText,
	confirmDialog,
	emptyRow,
	escapeHtml,
	icons,
	isEmptyContent,
	loadList,
	normalise,
	notify,
	readParams,
	skeletonRows,
	switchHtml,
	toast,
	tr,
	translate,
	URLize,
	wikiArticleUrl,
	wikiCategoryUrl,
} from "/public/ui.js";

const el = {
	backIcon: document.getElementById("category-edit-back-icon"),
	title: document.getElementById("category-edit-title"),
	lang: document.getElementById("category-edit-lang"),
	state: document.getElementById("category-edit-state"),
	count: document.getElementById("category-edit-count"),
	enabled: document.getElementById("category-edit-enabled"),
	wiki: document.getElementById("category-edit-wiki"),
	wikiIcon: document.getElementById("category-edit-wiki-icon"),
	form: document.getElementById("category-edit-form"),
	newTitle: document.getElementById("category-edit-new-title-input"),
	selectLang: document.getElementById("category-edit-select-lang"),
	hint: document.getElementById("category-edit-hint"),
	cancel: document.getElementById("category-edit-cancel"),
	submit: document.getElementById("category-edit-send-modify"),
	deleteBtn: document.getElementById("category-edit-delete"),
	articlesLink: document.getElementById("category-edit-articles-link"),
	createForm: document.getElementById("category-article-create"),
	createTitle: document.getElementById("category-article-title"),
	createSubmit: document.getElementById("category-article-submit"),
	createHint: document.getElementById("category-article-hint"),
	tbody: document.getElementById("category-articles-holder"),
};

el.backIcon.innerHTML = icons.arrowLeft;
el.wikiIcon.innerHTML = icons.external;

let category = null;
let categories = [];
let langs = [];
let articles = [];

const inCategory = (a) => category && a.category === category.title && a.lang === category.lang;



async function load({ title, lang } = {}) {
	try {
		[categories, langs, articles] = await Promise.all([
			loadList("/api/v1/categories/all"),
			loadList("/api/v1/categories/get-langs"),
			loadList("/api/v1/articles/all"),
		]);
	} catch (error) {
		console.error("Erreur lors du chargement des données :", error);
		notify.loadError();
		el.tbody.innerHTML = emptyRow(4, `<strong>${tr("ui.load_error.categories", "Unable to load categories")}</strong>`);
		translate();
		return false;
	}

	const params = readParams();
	const found = title
		? categories.find((c) => c.title === title && c.lang === lang)
		: categories.find((c) => c.title_urlized === params.get("category") && c.lang === params.get("lang"));

	if (!found) {
		window.location.replace("/dashboard/categories");
		return false;
	}
	category = found;
	history.replaceState(null, "", categoryEditUrl(category));

	for (const control of [el.enabled, el.newTitle, el.selectLang, el.deleteBtn, el.createTitle, el.createSubmit]) {
		control.disabled = false;
	}
	renderHeader();
	resetForm();
	renderArticles();
	return true;
}

function langLabel(code) {
	const found = langs.find((l) => l.lang.code === code);
	return found ? `${found.lang.name} (${code})` : code;
}

function renderHeader() {
	document.title = `${category.title} - Edit Category - Pastanetwork Wiki Manager`;
	el.title.textContent = category.title;
	el.lang.textContent = category.lang;
	el.lang.title = langLabel(category.lang);
	el.state.innerHTML = category.enabled
		? `<span class="badge badge-success">${tr("ui.state.published", "Published")}</span>`
		: `<span class="badge badge-muted">${tr("ui.state.hidden", "Hidden")}</span>`;
	el.count.textContent = String(articles.filter(inCategory).length);
	el.enabled.checked = Boolean(category.enabled);
	el.wiki.href = wikiCategoryUrl(category);
	el.articlesLink.href = `/dashboard/articles?${new URLSearchParams({ lang: category.lang, category: category.title_urlized })}`;
	translate();
}



function resetForm() {
	el.newTitle.value = category.title;
	el.selectLang.innerHTML = [...langs]
		.sort((a, b) => compareText(a.lang.name, b.lang.name))
		.map((l) => `<option value="${escapeHtml(l.lang.code)}">${escapeHtml(l.lang.name)} (${escapeHtml(l.lang.code)})</option>`)
		.join("");
	if (!langs.some((l) => l.lang.code === category.lang)) {
		el.selectLang.insertAdjacentHTML(
			"afterbegin",
			`<option value="${escapeHtml(category.lang)}">${escapeHtml(category.lang)}</option>`
		);
	}
	el.selectLang.value = category.lang;
	validateForm();
}

function validateForm() {
	const title = el.newTitle.value.trim();
	const lang = el.selectLang.value;
	const changed = title !== category.title || lang !== category.lang;
	let message = "";
	let stateAttr = "";

	if (title === "") {
		message = tr("ui.create.title_required", "The title can't be empty.");
		stateAttr = "error";
	} else if (
		changed &&
		categories.some(
			(c) => c !== category && c.lang === lang && normalise(c.title) === normalise(title)
		)
	) {
		message = tr("ui.create.duplicate_category", "This category already exists in this language.");
		stateAttr = "error";
	} else if (lang !== category.lang) {
		message = tr("ui.category.lang_change_hint", "Changing the language moves this category and its links to another section of the wiki.");
	}

	el.hint.innerHTML = message;
	el.hint.dataset.state = stateAttr;
	el.newTitle.setAttribute("aria-invalid", stateAttr === "error" ? "true" : "false");
	el.submit.disabled = !changed || stateAttr === "error";
	el.cancel.disabled = !changed;
	translate();
	return changed && stateAttr !== "error";
}

el.newTitle.addEventListener("input", validateForm);
el.selectLang.addEventListener("change", validateForm);
el.cancel.addEventListener("click", resetForm);

el.form.addEventListener("submit", async (event) => {
	event.preventDefault();
	if (!validateForm()) return;

	const title = el.newTitle.value.trim();
	const lang = el.selectLang.value;
	el.submit.disabled = true;
	const result = await api("PUT", "/api/v1/categories/modify", {
		title,
		prev_title: category.title,
		lang,
		prev_lang: category.lang,
		enabled: category.enabled,
	});
	if (!result.ok) {
		el.submit.disabled = false;
		notify.error();
		return;
	}
	toast(tr("ui.toast.saved", "Changes saved."), { type: "success" });
	if (!(await load({ title, lang }))) {
		window.location.replace(`/dashboard/categories/edit?category=${URLize(title)}&lang=${encodeURIComponent(lang)}`);
	}
});

el.enabled.addEventListener("change", async () => {
	const wanted = el.enabled.checked;
	el.enabled.disabled = true;
	const result = await api("PUT", "/api/v1/categories/modify", {
		title: category.title,
		prev_title: category.title,
		lang: category.lang,
		prev_lang: category.lang,
		enabled: wanted,
		prev_enabled: category.enabled,
	});
	el.enabled.disabled = false;
	if (!result.ok) {
		el.enabled.checked = category.enabled;
		notify.error();
		return;
	}
	category.enabled = wanted;
	renderHeader();
	toast(
		wanted
			? tr("ui.toast.category_published", "Category published on the wiki.")
			: tr("ui.toast.category_hidden", "Category hidden from the wiki."),
		{ type: "success" }
	);
});

el.deleteBtn.addEventListener("click", async () => {
	const linked = articles.filter(inCategory).length;
	const confirmed = await confirmDialog({
		bodyHtml:
			`<p>${tr("alert.delete.msg.are_u_sure_u_want_to_del", "Are you sure you want to delete:")}</p>
			<div class="modal-target">${escapeHtml(category.title)} <span class="badge badge-lang">${escapeHtml(category.lang)}</span></div>` +
			(linked > 0
				? `<p class="modal-warning"><strong>${linked}</strong> ${tr("ui.delete.linked_articles", "article(s) belong to this selection. Check what happens to them before confirming.")}</p>`
				: ""),
		confirmHtml: tr("ui.delete.confirm_category", "Delete category"),
	});
	if (!confirmed) return;

	const result = await api("PUT", "/api/v1/categories/delete", { title: category.title, lang: category.lang });
	if (!result.ok) {
		notify.error();
		return;
	}
	window.location.href = "/dashboard/categories";
});



function renderArticles() {
	const list = articles.filter(inCategory).sort((a, b) => compareText(a.title, b.title));
	if (list.length === 0) {
		el.tbody.innerHTML = emptyRow(
			4,
			`<strong>${tr("ui.empty.category_articles", "This category has no articles yet")}</strong>
			<span>${tr("ui.empty.category_articles_hint", "Use the field above to write the first one.")}</span>`
		);
		translate();
		return;
	}
	el.tbody.innerHTML = list
		.map((a) => {
			const title = escapeHtml(a.title);
			const words = String(a.content ?? "").split(/\s+/).filter(Boolean).length;
			return `
			<tr data-title="${title}">
				<td>
					<div class="cell-title">
						<a class="link" href="${escapeHtml(articleEditUrl(a))}">${title}</a>
						${isEmptyContent(a.content) ? `<span class="badge badge-warning">${tr("ui.badge.empty", "Empty")}</span>` : ""}
					</div>
				</td>
				<td class="col-narrow col-num hide-sm muted">${words.toLocaleString(document.documentElement.lang || undefined)}</td>
				<td class="col-narrow">${switchHtml({ checked: a.enabled, label: `Publish ${a.title}` })}</td>
				<td class="col-actions">
					<div class="row-actions">
						<a class="btn-icon" href="${escapeHtml(articleEditUrl(a))}" aria-label="Edit ${title}" title="Edit">${icons.pen}</a>
						<a class="btn-icon" href="${escapeHtml(wikiArticleUrl(a))}" target="_blank" rel="noopener" aria-label="View ${title} on the wiki" title="View on the wiki">${icons.external}</a>
					</div>
				</td>
			</tr>`;
		})
		.join("");
	translate();
}

el.tbody.addEventListener("change", async (event) => {
	if (event.target.dataset.type !== "enabled") return;
	const row = event.target.closest("tr[data-title]");
	const target = articles.find((a) => inCategory(a) && a.title === row.dataset.title);
	if (!target) return;

	const input = event.target;
	input.disabled = true;
	row.classList.add("is-pending");
	const result = await api("PUT", "/api/v1/articles/modify", {
		category: { name: target.category, lang: target.lang },
		prev_category: { name: target.category, lang: target.lang },
		title: target.title,
		prev_title: target.title,
		content: target.content,
		enabled: input.checked,
		prev_enabled: target.enabled,
	});
	input.disabled = false;
	row.classList.remove("is-pending");
	if (!result.ok) {
		input.checked = target.enabled;
		notify.error();
		return;
	}
	target.enabled = input.checked;
});

function validateCreate({ showEmpty = false } = {}) {
	const title = el.createTitle.value.trim();
	let message = "";
	if (title && articles.some((a) => inCategory(a) && normalise(a.title) === normalise(title))) {
		message = tr("ui.create.duplicate", "An article with this title already exists in this category.");
	} else if (!title && showEmpty) {
		message = tr("ui.create.title_required", "The title can't be empty.");
	}
	el.createHint.innerHTML = message;
	el.createHint.dataset.state = message ? "error" : "";
	el.createTitle.setAttribute("aria-invalid", message && title ? "true" : "false");
	translate();
	return !message && title !== "";
}

el.createTitle.addEventListener("input", () => validateCreate());

el.createForm.addEventListener("submit", async (event) => {
	event.preventDefault();
	if (!validateCreate({ showEmpty: true })) {
		el.createTitle.focus();
		return;
	}
	const title = el.createTitle.value.trim();
	el.createSubmit.disabled = true;
	const result = await api("POST", "/api/v1/articles/publish", {
		category: { name: category.title, lang: category.lang },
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
	try {
		articles = await loadList("/api/v1/articles/all");
	} catch (error) {
		console.error("Rechargement des articles impossible :", error);
	}
	renderHeader();
	renderArticles();

	const created = articles.find((a) => inCategory(a) && a.title === title);
	toast(`<strong>${escapeHtml(title)}</strong> ${tr("ui.toast.created", "created (hidden).")}`, {
		type: "success",
		duration: 8000,
		action: created ? { html: tr("ui.toast.open_editor", "Open editor"), href: articleEditUrl(created) } : null,
	});
	el.createTitle.focus();
});



el.tbody.innerHTML = skeletonRows(4, 3);
translate();
await load();
