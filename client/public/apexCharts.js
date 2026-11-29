export const chartColors = {
	categorical: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"],
	accent: "#fdd92d", 
	rest: "#6b6b6b",
	surface: "#111111",
	grid: "#303030",
	axis: "#474747",
	ink: "#efefef",
	ink2: "#9c9c9c",
};

const MAX_SLICES = 8;
const BAR_THICKNESS = 22;

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
const format = (n) => Number(n).toLocaleString(document.documentElement.lang || undefined);

function escapeHtml(value) {
	return String(value ?? "")
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");
}

function isObject(value) {
	return value && typeof value === "object" && !Array.isArray(value);
}

function merge(target, source) {
	for (const [key, value] of Object.entries(source ?? {})) {
		target[key] = isObject(value) && isObject(target[key]) ? merge({ ...target[key] }, value) : value;
	}
	return target;
}

function resolve(target) {
	const el = typeof target === "string" ? document.querySelector(target) : target;
	if (!el) throw new Error(`Conteneur de graphique introuvable : ${target}`);
	return el;
}

function baseOptions(type, height) {
	return {
		chart: {
			type,
			height,
			background: "transparent",
			foreColor: chartColors.ink2,
			fontFamily: getComputedStyle(document.body).fontFamily,
			toolbar: { show: false },
			zoom: { enabled: false },
			parentHeightOffset: 0,
			animations: { enabled: !reducedMotion(), speed: 350 },
		},
		theme: { mode: "dark" },
		dataLabels: { enabled: false },
		grid: {
			borderColor: chartColors.grid,
			strokeDashArray: 0,
			padding: { left: 8, right: 16 },
		},
		legend: {
			position: "bottom",
			fontSize: "13px",
			labels: { colors: chartColors.ink2 },
			markers: { size: 6, shape: "circle", strokeWidth: 0 },
			itemMargin: { horizontal: 10, vertical: 4 },
		},
		tooltip: {
			theme: "dark",
			fillSeriesColor: false,
			style: { fontSize: "13px" },
			y: { formatter: (value) => format(value) },
		},
		states: {
			hover: { filter: { type: "lighten", value: 0.08 } },
			active: { filter: { type: "none" } },
		},
		noData: { text: "—", style: { color: chartColors.ink2 } },
	};
}

export function countBy(list, key, labelOf = (value) => value) {
	const counts = new Map();
	for (const item of list) {
		const value = item[key];
		counts.set(value, (counts.get(value) ?? 0) + 1);
	}
	return [...counts]
		.map(([value, count]) => ({ key: value, label: labelOf(value), value: count }))
		.sort((a, b) => b.value - a.value || String(a.label).localeCompare(String(b.label)));
}

export function foldOther(entries, max = MAX_SLICES, otherLabel = "Other") {
	if (entries.length <= max) return entries;
	const kept = entries.slice(0, max - 1);
	const rest = entries.slice(max - 1).reduce((sum, e) => sum + e.value, 0);
	return [...kept, { key: "__other__", label: otherLabel, value: rest, isOther: true }];
}

export function renderDataTable(container, { summary = "Show data", summaryKey = "ui.chart.show_data", columns, rows }) {
	const details = document.createElement("details");
	details.className = "chart-table";
	details.innerHTML = `
		<summary data-traduction="${escapeHtml(summaryKey)}">${escapeHtml(summary)}</summary>
		<table>
			<thead><tr>${columns.map((c) => `<th scope="col">${escapeHtml(c)}</th>`).join("")}</tr></thead>
			<tbody>${rows
				.map((row) => `<tr>${row.map((cell, i) => (i === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(typeof cell === "number" ? format(cell) : cell)}</td>`)).join("")}</tr>`)
				.join("")}</tbody>
		</table>`;
	container.appendChild(details);
	return details;
}

function mount(target, emptyText) {
	const host = resolve(target);
	const canvas = document.createElement("div");
	canvas.className = "chart-canvas";
	host.appendChild(canvas);
	return { host, canvas, empty: () => (canvas.outerHTML = `<div class="chart-empty">${escapeHtml(emptyText)}</div>`) };
}

function draw(canvas, options) {
	if (typeof window.ApexCharts !== "function") {
		canvas.innerHTML = `<div class="chart-empty">ApexCharts indisponible</div>`;
		return null;
	}
	const chart = new window.ApexCharts(canvas, options);
	chart.render();
	return chart;
}

/**
 * @param {string|Element} target
 * @param {{entries: {label: string, value: number, isOther?: boolean}[], totalLabel?: string, otherLabel?: string, height?: number,
 *          emptyText?: string, table?: {summary?: string, columns: string[]}}} config
 */
export function renderDonut(
	target,
	{ entries, totalLabel = "Total", otherLabel = "Other", height = 300, emptyText = "—", table = null }
) {
	const { host, canvas, empty } = mount(target, emptyText);
	const data = foldOther(entries.filter((e) => e.value > 0), MAX_SLICES, otherLabel);
	if (data.length === 0) {
		empty();
		return { chart: null, host };
	}

	let slot = 0;
	const colors = data.map((e) => (e.isOther ? chartColors.rest : chartColors.categorical[slot++]));
	const total = data.reduce((sum, e) => sum + e.value, 0);

	const options = merge(baseOptions("donut", height), {
		series: data.map((e) => e.value),
		labels: data.map((e) => e.label),
		colors,
		stroke: { width: 2, colors: [chartColors.surface] },
		dataLabels: {
			enabled: data.length <= 4,
			formatter: (pct) => (pct >= 8 ? `${Math.round(pct)} %` : ""),
			style: { fontSize: "12px", fontWeight: 700, colors: ["#ffffff"] },
			dropShadow: { enabled: false },
		},
		plotOptions: {
			pie: {
				expandOnClick: false,
				donut: {
					size: "68%",
					labels: {
						show: true,
						name: { color: chartColors.ink2, fontSize: "13px", offsetY: 22 },
						value: { color: chartColors.ink, fontSize: "28px", fontWeight: 800, offsetY: -14, formatter: (v) => format(v) },
						total: { show: true, showAlways: true, label: totalLabel, color: chartColors.ink2, fontSize: "13px", formatter: () => format(total) },
					},
				},
			},
		},
		tooltip: {
			y: { formatter: (value) => `${format(value)} (${Math.round((value / total) * 100)} %)` },
		},
	});

	const chart = draw(canvas, options);
	if (table) {
		renderDataTable(host, {
			summary: table.summary,
			columns: table.columns,
			rows: data.map((e) => [e.label, e.value, `${Math.round((e.value / total) * 100)} %`]),
		});
	}
	return { chart, host };
}

/**
 * @param {string|Element} target
 * @param {{categories: string[], series: {name: string, data: number[], color: string}[], horizontal?: boolean,
 *          stacked?: boolean, height?: number, showValues?: boolean, emptyText?: string,
 *          table?: {summary?: string, columns: string[]}}} config
 */
export function renderBars(
	target,
	{ categories, series, horizontal = false, stacked = false, height, showValues = false, emptyText = "—", table = null }
) {
	const { host, canvas, empty } = mount(target, emptyText);
	if (categories.length === 0 || series.every((s) => s.data.every((v) => !v))) {
		empty();
		return { chart: null, host };
	}

	const bands = categories.length;
	const perBand = stacked ? 1 : series.length;
	const chartHeight = height ?? (horizontal ? Math.max(180, bands * 38 + 70) : 300);

	const width = canvas.clientWidth || host.clientWidth || 600;
	const bandSize = horizontal ? (chartHeight - 70) / bands : (width - 60) / bands;
	const pct = Math.min(80, Math.max(8, ((BAR_THICKNESS * perBand + 2 * (perBand - 1)) / bandSize) * 100));

	const options = merge(baseOptions("bar", chartHeight), {
		chart: { stacked },
		series: series.map(({ name, data }) => ({ name, data })),
		colors: series.map((s) => s.color),
		stroke: { show: true, width: 2, colors: ["transparent"] },
		plotOptions: {
			bar: {
				horizontal,
				borderRadius: 4,
				borderRadiusApplication: "end",
				borderRadiusWhenStacked: "last",
				barHeight: `${pct}%`,
				columnWidth: `${pct}%`,
				dataLabels: {
					position: "top",
					total: {
						enabled: stacked && showValues,
						offsetX: horizontal ? 6 : 0,
						style: { color: chartColors.ink2, fontSize: "12px", fontWeight: 600 },
					},
				},
			},
		},
		dataLabels: {
			enabled: !stacked && showValues,
			formatter: (v) => (v ? format(v) : ""),
			offsetY: horizontal ? 0 : -20,
			offsetX: horizontal ? 18 : 0,
			style: { fontSize: "12px", fontWeight: 600, colors: [chartColors.ink2] },
		},
		xaxis: {
			categories,
			axisBorder: { show: true, color: chartColors.axis },
			axisTicks: { show: false },
			labels: {
				style: { colors: chartColors.ink2, fontSize: "12px" },
				formatter: horizontal ? (v) => format(Math.round(v)) : undefined,
				trim: true,
				hideOverlappingLabels: true,
			},
			tickAmount: horizontal ? Math.min(6, Math.max(...series.flatMap((s) => s.data)) || 1) : undefined,
		},
		yaxis: {
			forceNiceScale: true,
			decimalsInFloat: 0,
			labels: {
				style: { colors: chartColors.ink2, fontSize: "12px" },
				maxWidth: horizontal ? 220 : 60,
				formatter: horizontal ? undefined : (v) => format(Math.round(v)),
			},
		},
		grid: {
			xaxis: { lines: { show: horizontal } },
			yaxis: { lines: { show: !horizontal } },
		},
		legend: { show: series.length > 1 },
		tooltip: { shared: series.length > 1, intersect: false },
	});

	const chart = draw(canvas, options);
	if (table) {
		renderDataTable(host, {
			summary: table.summary,
			columns: table.columns,
			rows: categories.map((label, i) => [label, ...series.map((s) => s.data[i] ?? 0)]),
		});
	}
	return { chart, host };
}

export async function displayGraphDonut(list, filter_param, tag_id) {
	return renderDonut(tag_id, { entries: countBy(list, filter_param) });
}
