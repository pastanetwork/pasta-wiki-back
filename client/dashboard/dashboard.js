import { chartColors, countBy, renderBars, renderDonut } from "/public/apexCharts.js";
import {
	NONE_CATEGORY,
	articleEditUrl,
	categoryEditUrl,
	compareText,
	escapeHtml,
	icons,
	isEmptyContent,
	loadList,
	notify,
	t,
	tr,
	translate,
} from "/public/ui.js";

const TODO_LIMIT = 5;
const TOP_CATEGORIES = 10;
const LENGTH_BUCKETS = [
	{ max: 0, key: "ui.chart.bucket_empty", fallback: "Empty" },
	{ max: 99, label: "1–99" },
	{ max: 299, label: "100–299" },
	{ max: 799, label: "300–799" },
	{ max: Infinity, label: "800+" },
];

const el = {
	categories: document.getElementById("stat-categories"),
	categoriesPublished: document.getElementById("stat-categories-published"),
	articles: document.getElementById("stat-articles"),
	articlesPublished: document.getElementById("stat-articles-published"),
	articlesRate: document.getElementById("stat-articles-rate"),
	articlesMeter: document.getElementById("stat-articles-meter"),
	empty: document.getElementById("stat-empty"),
	words: document.getElementById("stat-words"),
	langs: document.getElementById("stat-langs"),
	todo: document.getElementById("todo-list"),
	charts: {
		categories: document.getElementById("chart-categories"),
		langs: document.getElementById("chart-langs"),
		coverage: document.getElementById("chart-coverage"),
		length: document.getElementById("chart-length"),
	},
};

for (const slot of document.querySelectorAll('[data-icon="plus"]')) slot.innerHTML = icons.plus;

let data = null;
let charts = [];

const wordCount = (content) => String(content ?? "").split(/\s+/).filter(Boolean).length;
const langLabel = (code) => (code === NONE_CATEGORY ? t("ui.category.none", "No category") : code.toUpperCase());



function todoGroup({ titleHtml, items, href, render }) {
	if (items.length === 0) return "";
	const shown = items.slice(0, TODO_LIMIT);
	return `
		<div class="todo-group">
			<h3>${titleHtml} <span class="badge">${items.length}</span></h3>
			<ul>
				${shown.map(render).join("")}
				${
					items.length > TODO_LIMIT
						? `<li><a class="todo-more link-accent" href="${escapeHtml(href)}">${tr("ui.todo.see_all", "See all")} (${items.length})</a></li>`
						: ""
				}
			</ul>
		</div>`;
}

const articleItem = (a) => `<li><a href="${escapeHtml(articleEditUrl(a))}">
	<span class="todo-item-title">${escapeHtml(a.title)}</span>
	<span class="badge badge-lang">${escapeHtml(a.lang)}</span>
</a></li>`;

const categoryItem = (c) => `<li><a href="${escapeHtml(categoryEditUrl(c))}">
	<span class="todo-item-title">${escapeHtml(c.title)}</span>
	<span class="badge badge-lang">${escapeHtml(c.lang)}</span>
</a></li>`;

function renderTodo({ categories, articles }) {
	const byTitle = (a, b) => compareText(a.title, b.title);
	const html = [
		todoGroup({
			titleHtml: tr("ui.todo.no_category", "Articles without category"),
			items: articles.filter((a) => a.category === NONE_CATEGORY).sort(byTitle),
			href: "/dashboard/articles?category=none",
			render: articleItem,
		}),
		todoGroup({
			titleHtml: tr("ui.todo.empty_articles", "Empty articles"),
			items: articles.filter((a) => isEmptyContent(a.content)).sort(byTitle),
			href: "/dashboard/articles?state=empty",
			render: articleItem,
		}),
		todoGroup({
			titleHtml: tr("ui.todo.hidden_articles", "Written but hidden"),
			items: articles.filter((a) => !a.enabled && !isEmptyContent(a.content) && a.category !== NONE_CATEGORY).sort(byTitle),
			href: "/dashboard/articles?state=disabled",
			render: articleItem,
		}),
		todoGroup({
			titleHtml: tr("ui.todo.empty_categories", "Categories without articles"),
			items: categories.filter((c) => !articles.some((a) => a.category === c.title && a.lang === c.lang)).sort(byTitle),
			href: "/dashboard/categories?state=empty",
			render: categoryItem,
		}),
	].join("");

	el.todo.innerHTML =
		html ||
		`<div class="todo-done"><strong>${tr("ui.todo.done", "All clear")}</strong>
			<span>${tr("ui.todo.done_hint", "Every article has content and a category.")}</span></div>`;
}



function renderStats({ categories, articles }) {
	const published = articles.filter((a) => a.enabled).length;
	const rate = articles.length ? Math.round((published / articles.length) * 100) : 0;
	const langs = new Set([...categories.map((c) => c.lang), ...articles.map((a) => a.lang)]);
	langs.delete(NONE_CATEGORY);

	el.categories.textContent = categories.length.toLocaleString(document.documentElement.lang || undefined);
	el.categoriesPublished.textContent = categories.filter((c) => c.enabled).length.toLocaleString(document.documentElement.lang || undefined);
	el.articles.textContent = articles.length.toLocaleString(document.documentElement.lang || undefined);
	el.articlesPublished.textContent = published.toLocaleString(document.documentElement.lang || undefined);
	el.articlesRate.textContent = `${rate} %`;
	el.articlesMeter.style.width = `${rate}%`;
	el.empty.textContent = articles.filter((a) => isEmptyContent(a.content)).length.toLocaleString(document.documentElement.lang || undefined);
	el.words.textContent = articles.reduce((sum, a) => sum + wordCount(a.content), 0).toLocaleString(document.documentElement.lang || undefined);
	el.langs.textContent = String(langs.size);
}



function clearCharts() {
	for (const { chart } of charts) chart?.destroy();
	charts = [];
	for (const host of Object.values(el.charts)) host.innerHTML = "";
}

function renderCharts({ categories, articles }) {
	clearCharts();
	const emptyText = t("ui.chart.empty", "No data yet");
	const published = t("ui.state.published", "Published");
	const hidden = t("ui.state.hidden", "Hidden");
	const tableSummary = t("ui.chart.show_data", "Show data");

	const perCategory = new Map();
	for (const a of articles) {
		const label = a.category === NONE_CATEGORY ? t("ui.category.none", "No category") : `${a.category} (${a.lang})`;
		const row = perCategory.get(label) ?? { label, published: 0, hidden: 0 };
		a.enabled ? row.published++ : row.hidden++;
		perCategory.set(label, row);
	}
	let rows = [...perCategory.values()].sort((x, y) => y.published + y.hidden - (x.published + x.hidden) || compareText(x.label, y.label));
	if (rows.length > TOP_CATEGORIES) {
		const rest = rows.slice(TOP_CATEGORIES - 1);
		rows = [
			...rows.slice(0, TOP_CATEGORIES - 1),
			{
				label: t("ui.chart.other", "Other"),
				published: rest.reduce((s, r) => s + r.published, 0),
				hidden: rest.reduce((s, r) => s + r.hidden, 0),
			},
		];
	}
	charts.push(
		renderBars(el.charts.categories, {
			categories: rows.map((r) => r.label),
			series: [
				{ name: published, data: rows.map((r) => r.published), color: chartColors.accent },
				{ name: hidden, data: rows.map((r) => r.hidden), color: chartColors.rest },
			],
			horizontal: true,
			stacked: true,
			showValues: true,
			emptyText,
			table: { summary: tableSummary, columns: [t("dashboard.articles.table.category", "Category"), published, hidden] },
		})
	);

	charts.push(
		renderDonut(el.charts.langs, {
			entries: countBy(articles, "lang", langLabel),
			totalLabel: t("dashboard.articles", "Articles"),
			otherLabel: t("ui.chart.other", "Other"),
			emptyText,
			table: { summary: tableSummary, columns: [t("dashboard.articles.table.lang_code", "Lang"), t("dashboard.articles", "Articles"), "%"] },
		})
	);

	const langs = [...new Set([...categories.map((c) => c.lang), ...articles.map((a) => a.lang)])]
		.filter((l) => l !== NONE_CATEGORY)
		.sort(compareText);
	const catLabel = t("dashboard.categories", "Categories");
	const artLabel = t("dashboard.articles", "Articles");
	charts.push(
		renderBars(el.charts.coverage, {
			categories: langs.map((l) => l.toUpperCase()),
			series: [
				{ name: catLabel, data: langs.map((l) => categories.filter((c) => c.lang === l).length), color: chartColors.categorical[0] },
				{ name: artLabel, data: langs.map((l) => articles.filter((a) => a.lang === l).length), color: chartColors.categorical[1] },
			],
			showValues: true,
			emptyText,
			table: { summary: tableSummary, columns: [t("dashboard.articles.table.lang_code", "Lang"), catLabel, artLabel] },
		})
	);

	const counts = LENGTH_BUCKETS.map(() => 0);
	for (const a of articles) {
		const words = wordCount(a.content);
		counts[LENGTH_BUCKETS.findIndex((b) => words <= b.max)]++;
	}
	const bucketLabels = LENGTH_BUCKETS.map((b) => (b.key ? t(b.key, b.fallback) : `${b.label} ${t("ui.editor.words", "words")}`));
	charts.push(
		renderBars(el.charts.length, {
			categories: bucketLabels,
			series: [{ name: artLabel, data: counts, color: chartColors.accent }],
			showValues: true,
			height: 260,
			emptyText,
			table: { summary: tableSummary, columns: [t("ui.chart.length", "Article length"), artLabel] },
		})
	);

	translate();
}



async function initDashboard() {
	try {
		const [categories, articles] = await Promise.all([
			loadList("/api/v1/categories/all"),
			loadList("/api/v1/articles/all"),
		]);
		data = { categories, articles };
	} catch (error) {
		console.error("Erreur lors du chargement du tableau de bord :", error);
		el.todo.innerHTML = "";
		notify.loadError();
		return;
	}

	renderStats(data);
	renderTodo(data);
	translate();
	try {
		renderCharts(data);
	} catch (error) {
		console.error("Erreur lors de l'affichage des graphiques :", error);
	}
}

document.addEventListener("langchange", () => {
	if (!data) return;
	renderStats(data);
	renderCharts(data);
});

translate();
initDashboard();
