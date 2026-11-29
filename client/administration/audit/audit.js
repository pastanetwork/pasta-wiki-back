import { chartColors, renderBars } from "/public/apexCharts.js";
import {
	bindSearchShortcut,
	debounce,
	emptyRow,
	escapeHtml,
	formatDate,
	formatNumber,
	formatRelative,
	icons,
	normalise,
	readParams,
	skeletonRows,
	t,
	tr,
	translate,
	writeParams,
} from "/public/ui.js";
import { accessErrorHtml, actionLabelHtml, actionTone, adminGet, permLabel } from "/administration/admin.js";

const PAGE_SIZE = 50;
const COLSPAN = 5;
const TYPES = [
	{ prefix: "article.", key: "dashboard.articles", fallback: "Articles" },
	{ prefix: "category.", key: "dashboard.categories", fallback: "Categories" },
	{ prefix: "user.", key: "administration.title.users", fallback: "Users" },
	{ prefix: "role.", key: "administration.title.roles", fallback: "Roles" },
];

const el = {
	search: document.getElementById("audit-search"),
	type: document.getElementById("audit-filter-type"),
	days: document.getElementById("audit-filter-days"),
	refresh: document.getElementById("audit-refresh"),
	tbody: document.getElementById("audit-tbody"),
	summary: document.getElementById("audit-summary"),
	more: document.getElementById("audit-more"),
	chart: document.getElementById("chart-activity"),
};

document.querySelector(".search-icon").innerHTML = icons.search;
el.refresh.innerHTML = icons.refresh;

const params = readParams();
const state = {
	q: params.get("q") ?? "",
	type: params.get("type") ?? "",
	days: ["7", "30", "90", "365"].includes(params.get("days")) ? params.get("days") : "90",
};
el.search.value = state.q;
el.type.value = state.type;
el.days.value = state.days;

let entries = [];
let shown = PAGE_SIZE;
let chart = null;
let loaded = false;



async function load() {
	el.refresh.classList.add("is-spinning");
	try {
		entries = await adminGet(`/audit?days=${state.days}&limit=5000`);
	} catch (error) {
		el.refresh.classList.remove("is-spinning");
		el.tbody.innerHTML = emptyRow(COLSPAN, accessErrorHtml(error));
		translate();
		return;
	}
	el.refresh.classList.remove("is-spinning");
	for (const e of entries) e._search = normalise(`${e.actor_name ?? ""} ${e.target ?? ""} ${e.action}`);
	loaded = true;
	shown = PAGE_SIZE;
	render();
	renderChart();
}



function detailsHtml(entry) {
	const d = entry.details;
	if (!d || typeof d !== "object") return "";
	const parts = [];
	if (d.from !== undefined || d.to !== undefined) {
		parts.push(`${escapeHtml(d.from ?? "—")} → ${escapeHtml(d.to ?? entry.target ?? "—")}`);
	}
	if (d.previous_name) parts.push(`${tr("admin.audit.renamed_from", "Renamed from")} ${escapeHtml(d.previous_name)}`);
	if (Array.isArray(d.added) && d.added.length) parts.push(`+ ${escapeHtml(d.added.map(permName).join(", "))}`);
	if (Array.isArray(d.removed) && d.removed.length) parts.push(`− ${escapeHtml(d.removed.map(permName).join(", "))}`);
	if (Array.isArray(d.perms) && d.perms.length) parts.push(escapeHtml(d.perms.map(permName).join(", ")));
	if (Array.isArray(d.changed) && d.changed.length) parts.push(escapeHtml(d.changed.join(", ")));
	return parts.join("<br>");
}

const PERM_CODES = { 1: "dashboard.access", 2: "categories.create", 3: "categories.modify", 4: "categories.delete", 5: "articles.create", 6: "articles.modify", 7: "articles.delete", 8: "articles.read_all", 9: "categories.read_all", 10: "admin.access", 11: "users.read" };
const permName = (id) => (PERM_CODES[id] ? permLabel(PERM_CODES[id]) : `#${id}`);



function visible() {
	const needle = normalise(state.q);
	return entries.filter((e) => (!state.type || e.action.startsWith(state.type)) && (!needle || e._search.includes(needle)));
}

function render() {
	if (!loaded) return;
	const rows = visible();
	if (entries.length === 0) {
		el.tbody.innerHTML = emptyRow(COLSPAN, `<strong>${tr("admin.audit.empty", "Nothing recorded yet.")}</strong>`);
	} else if (rows.length === 0) {
		el.tbody.innerHTML = emptyRow(COLSPAN, `<strong>${tr("ui.empty.no_match", "No result matches these filters")}</strong>`);
	} else {
		el.tbody.innerHTML = rows
			.slice(0, shown)
			.map((e) => {
				const tone = actionTone(e.action);
				return `<tr>
					<td class="nowrap"><span title="${escapeHtml(formatDate(e.date))}">${escapeHtml(formatRelative(e.date))}</span></td>
					<td><strong>${escapeHtml(e.actor_name ?? "—")}</strong>${e.ip ? `<span class="cell-sub mono-cell">${escapeHtml(e.ip)}</span>` : ""}</td>
					<td><span class="badge ${tone === "danger" ? "badge-danger" : tone === "success" ? "badge-success" : ""}">${actionLabelHtml(e.action)}</span></td>
					<td class="audit-target">${escapeHtml(e.target ?? "")}</td>
					<td class="audit-details hide-sm">${detailsHtml(e)}</td>
				</tr>`;
			})
			.join("");
	}
	const count = Math.min(shown, rows.length);
	el.summary.innerHTML = rows.length
		? `<strong>${formatNumber(count)}</strong> ${tr("ui.summary.of", "of")} ${formatNumber(rows.length)}`
		: "";
	el.more.hidden = rows.length <= shown;
	writeParams({ q: state.q, type: state.type, days: state.days === "90" ? "" : state.days });
	translate();
}

function renderChart() {
	chart?.chart?.destroy();
	el.chart.innerHTML = "";
	const days = Number(state.days);
	const step = days > 90 ? 7 : 1;
	const buckets = Math.ceil(days / step);
	const start = new Date();
	start.setHours(0, 0, 0, 0);
	start.setDate(start.getDate() - (buckets * step - 1));

	const series = TYPES.map((type, i) => ({ name: t(type.key, type.fallback), data: Array(buckets).fill(0), color: chartColors.categorical[i] }));
	for (const e of entries) {
		const index = Math.floor((new Date(e.date) - start) / (86400000 * step));
		const type = TYPES.findIndex((ty) => e.action.startsWith(ty.prefix));
		if (index >= 0 && index < buckets && type !== -1) series[type].data[index]++;
	}
	const fmt = new Intl.DateTimeFormat(document.documentElement.lang || undefined, { day: "numeric", month: "short" });
	const labels = Array.from({ length: buckets }, (_, i) => {
		const d = new Date(start);
		d.setDate(start.getDate() + i * step);
		return fmt.format(d);
	});
	chart = renderBars(el.chart, {
		categories: labels,
		series,
		stacked: true,
		height: 240,
		emptyText: t("admin.audit.empty", "Nothing recorded yet."),
		table: { summary: t("ui.chart.show_data", "Show data"), columns: [t("profil.c_logs.time", "Date"), ...series.map((s) => s.name)] },
	});
	translate();
}



el.search.addEventListener(
	"input",
	debounce(() => {
		state.q = el.search.value;
		shown = PAGE_SIZE;
		render();
	}, 120)
);
bindSearchShortcut(el.search);
el.type.addEventListener("change", () => {
	state.type = el.type.value;
	shown = PAGE_SIZE;
	render();
});
el.days.addEventListener("change", () => {
	state.days = el.days.value;
	load();
});
el.more.addEventListener("click", () => {
	shown += PAGE_SIZE;
	render();
});
el.refresh.addEventListener("click", load);
el.tbody.addEventListener("click", (event) => {
	if (event.target.closest('[data-action="retry"]')) load();
});
document.addEventListener("langchange", () => {
	render();
	renderChart();
});

el.tbody.innerHTML = skeletonRows(COLSPAN);
translate();
await load();
