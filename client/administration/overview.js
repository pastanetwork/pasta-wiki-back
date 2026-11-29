import { chartColors, renderBars, renderDonut } from "/public/apexCharts.js";
import {
	escapeHtml,
	formatNumber,
	formatRelative,
	notify,
	statusTone,
	t,
	toast,
	tr,
	translate,
} from "/public/ui.js";
import { actionLabelHtml, adminGet, adminSend, userCellHtml } from "/administration/admin.js";

const DAYS = 30;
const LIST_LIMIT = 6;

const el = {
	accounts: document.getElementById("stat-accounts"),
	roles: document.getElementById("stat-roles"),
	pending: document.getElementById("stat-pending"),
	pendingCard: document.getElementById("stat-pending-card"),
	no2fa: document.getElementById("stat-no2fa"),
	no2faCard: document.getElementById("stat-no2fa-card"),
	failures: document.getElementById("stat-failures"),
	failuresCard: document.getElementById("stat-failures-card"),
	chartLogins: document.getElementById("chart-logins"),
	chartRoles: document.getElementById("chart-roles"),
	pendingList: document.getElementById("pending-list"),
	ipsList: document.getElementById("ips-list"),
	recentList: document.getElementById("recent-list"),
};

let state = { users: null, logs: null, audit: null, canManage: false };
let charts = [];

const emptyItem = (key, fallback) => `<li class="mini-empty">${tr(key, fallback)}</li>`;

/* ── Indicateurs ── */

function renderStats() {
	const { users, logs } = state;
	if (users) {
		const pending = users.users.filter((u) => !u.approved).length;
		const no2fa = users.users.filter((u) => !u.definitive).length;
		el.accounts.textContent = formatNumber(users.users.length);
		el.roles.textContent = formatNumber(users.roles.length);
		el.pending.textContent = formatNumber(pending);
		el.no2fa.textContent = formatNumber(no2fa);
		el.pendingCard.classList.toggle("is-alert", pending > 0);
		el.no2faCard.classList.toggle("is-alert", no2fa > 0);
	}
	if (logs) {
		const failures = logs.filter((l) => statusTone(l.status) !== "success").length;
		el.failures.textContent = formatNumber(failures);
		el.failuresCard.classList.toggle("is-alert", failures > 0);
	}
}

/* ── Graphiques ── */

function renderCharts() {
	for (const c of charts) c.chart?.destroy();
	charts = [];
	el.chartLogins.innerHTML = "";
	el.chartRoles.innerHTML = "";
	const emptyText = t("ui.chart.empty", "No data yet");
	const tableSummary = t("ui.chart.show_data", "Show data");

	if (state.logs) {
		const days = [];
		const today = new Date();
		today.setHours(0, 0, 0, 0);
		for (let i = DAYS - 1; i >= 0; i--) {
			const d = new Date(today);
			d.setDate(today.getDate() - i);
			days.push(d);
		}
		const keyOf = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
		const index = new Map(days.map((d, i) => [keyOf(d), i]));
		const ok = days.map(() => 0);
		const ko = days.map(() => 0);
		for (const log of state.logs) {
			const i = index.get(keyOf(new Date(log.date)));
			if (i !== undefined) statusTone(log.status) === "success" ? ok[i]++ : ko[i]++;
		}
		const fmt = new Intl.DateTimeFormat(document.documentElement.lang || undefined, { day: "numeric", month: "short" });
		charts.push(
			renderBars(el.chartLogins, {
				categories: days.map((d) => fmt.format(d)),
				series: [
					{ name: t("profil.logs.success", "Successful"), data: ok, color: chartColors.accent },
					{ name: t("profil.logs.failure", "Failed"), data: ko, color: chartColors.categorical[7] },
				],
				stacked: true,
				height: 240,
				emptyText,
				table: { summary: tableSummary, columns: [t("profil.c_logs.time", "Date"), t("profil.logs.success", "Successful"), t("profil.logs.failure", "Failed")] },
			})
		);
	}

	if (state.users) {
		const counts = new Map();
		for (const u of state.users.users) {
			const label = u.role ?? t("account.no_role", "No role");
			counts.set(label, (counts.get(label) ?? 0) + 1);
		}
		const entries = [...counts]
			.map(([label, value]) => ({ label, value }))
			.sort((a, b) => b.value - a.value);
		charts.push(
			renderDonut(el.chartRoles, {
				entries,
				totalLabel: t("admin.stats.accounts", "Accounts"),
				otherLabel: t("ui.chart.other", "Other"),
				height: 260,
				emptyText,
				table: { summary: tableSummary, columns: [t("profil.account.role", "Role"), t("admin.stats.accounts", "Accounts"), "%"] },
			})
		);
	}
	translate();
}

/* ── Listes ── */

function renderPending() {
	if (!state.users) return;
	const pending = state.users.users.filter((u) => !u.approved);
	if (pending.length === 0) {
		el.pendingList.innerHTML = emptyItem("admin.pending.none", "No account waiting.");
		return;
	}
	el.pendingList.innerHTML = pending
		.slice(0, LIST_LIMIT)
		.map(
			(u) => `<li data-user="${escapeHtml(u.user_id)}">
				<div class="grow">${userCellHtml(u)}</div>
				<span class="cell-sub nowrap">${escapeHtml(formatRelative(u.created_at))}</span>
				${
					state.canManage && !u.is_self
						? `<button type="button" class="btn btn-primary btn-sm" data-action="approve">${tr("admin.approve", "Approve")}</button>`
						: ""
				}
			</li>`
		)
		.join("");
}

function renderIps() {
	if (!state.logs) return;
	const byIp = new Map();
	for (const log of state.logs) {
		if (statusTone(log.status) === "success") continue;
		const row = byIp.get(log.ip) ?? { ip: log.ip, count: 0, accounts: new Set(), last: log.date };
		row.count++;
		row.accounts.add(log.username ?? log.email);
		if (new Date(log.date) > new Date(row.last)) row.last = log.date;
		byIp.set(log.ip, row);
	}
	const rows = [...byIp.values()].sort((a, b) => b.count - a.count).slice(0, LIST_LIMIT);
	el.ipsList.innerHTML =
		rows.length === 0
			? emptyItem("admin.ips.none", "No failed login. All good.")
			: rows
					.map(
						(r) => `<li>
							<span class="grow"><span class="mono-cell">${escapeHtml(r.ip ?? "—")}</span>
								<span class="cell-sub">${[...r.accounts].map(escapeHtml).join(", ")} · ${escapeHtml(formatRelative(r.last))}</span></span>
							<span class="badge badge-danger">${formatNumber(r.count)}</span>
						</li>`
					)
					.join("");
}

function renderRecent() {
	if (!state.audit) return;
	el.recentList.innerHTML =
		state.audit.length === 0
			? emptyItem("admin.audit.empty", "Nothing recorded yet.")
			: state.audit
					.slice(0, LIST_LIMIT + 2)
					.map(
						(a) => `<li>
							<span class="grow"><strong>${escapeHtml(a.actor_name ?? "—")}</strong> · ${actionLabelHtml(a.action)}
								<span class="cell-sub">${escapeHtml(a.target ?? "")}</span></span>
							<span class="cell-sub nowrap">${escapeHtml(formatRelative(a.date))}</span>
						</li>`
					)
					.join("");
}

function renderAll() {
	renderStats();
	renderPending();
	renderIps();
	renderRecent();
	renderCharts();
	translate();
}

/* ── Approbation rapide ── */

el.pendingList.addEventListener("click", async (event) => {
	const button = event.target.closest('[data-action="approve"]');
	if (!button) return;
	const id = button.closest("[data-user]").dataset.user;
	button.disabled = true;
	button.setAttribute("aria-busy", "true");
	const result = await adminSend("PUT", `/users/${encodeURIComponent(id)}/approved`, { approved: true });
	if (!result.ok) {
		button.disabled = false;
		button.removeAttribute("aria-busy");
		notify.error();
		return;
	}
	const user = state.users.users.find((u) => String(u.user_id) === id);
	if (user) user.approved = true;
	toast(`<strong>${escapeHtml(user?.username ?? "")}</strong> ${tr("admin.toast.approved", "approved.")}`, { type: "success" });
	renderStats();
	renderPending();
	translate();
});

/* ── Démarrage ── */

async function load() {
	const [users, logs, audit] = await Promise.allSettled([
		adminGet("/users"),
		adminGet(`/connect-logs?days=${DAYS}&limit=5000`),
		adminGet("/audit?days=30&limit=20"),
	]);
	state = {
		users: users.status === "fulfilled" ? users.value : null,
		logs: logs.status === "fulfilled" ? logs.value : null,
		audit: audit.status === "fulfilled" ? audit.value : null,
		canManage: users.status === "fulfilled" && users.value.can_manage,
	};

	const failed = [users, logs, audit].filter((r) => r.status === "rejected");
	if (failed.length === 3) {
		const status = failed[0].reason?.status;
		if (status === 401 || status === 403) window.location.replace("/403");
		else notify.loadError();
	}
	if (!state.logs) el.ipsList.innerHTML = emptyItem("admin.forbidden", "You don't have access to this section");
	if (!state.audit) el.recentList.innerHTML = emptyItem("admin.forbidden", "You don't have access to this section");
	if (!state.users) el.pendingList.innerHTML = emptyItem("admin.forbidden", "You don't have access to this section");
	renderAll();
}

document.addEventListener("langchange", renderAll);
translate();
await load();
