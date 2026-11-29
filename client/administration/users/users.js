import {
	askTwoFactor,
	bindSearchShortcut,
	bindSortHeaders,
	compareText,
	debounce,
	describeUserAgent,
	emptyRow,
	escapeHtml,
	formatDate,
	formatNumber,
	formatRelative,
	icons,
	messageOf,
	normalise,
	readParams,
	skeletonRows,
	statusTone,
	switchHtml,
	t,
	toast,
	tr,
	translate,
	writeParams,
} from "/public/ui.js";
import { accessErrorHtml, adminGet, adminSend, roleBadgeHtml, userCellHtml } from "/administration/admin.js";

const COLSPAN = 8;

const historyIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="currentColor" aria-hidden="true" viewBox="0 0 16 16"><path d="M8.515 1.019A7 7 0 0 0 8 1V0a8 8 0 0 1 .589.022zm2.004.45a7 7 0 0 0-.985-.299l.219-.976q.576.129 1.126.342zm1.37.71a7 7 0 0 0-.439-.27l.493-.87a8 8 0 0 1 .979.654l-.615.789a7 7 0 0 0-.418-.302zm1.834 1.79a7 7 0 0 0-.653-.796l.724-.69q.406.429.747.91zm.744 1.352a7 7 0 0 0-.214-.468l.893-.45a8 8 0 0 1 .45 1.088l-.95.313a7 7 0 0 0-.179-.483m.53 2.507a7 7 0 0 0-.1-1.025l.985-.17q.1.58.116 1.17zm-.131 1.538q.05-.254.081-.51l.993.123a8 8 0 0 1-.23 1.155l-.964-.267q.069-.247.12-.501m-.952 2.379q.276-.436.486-.908l.914.405q-.24.54-.555 1.038zm-.964 1.205q.183-.183.35-.378l.758.653a8 8 0 0 1-.401.432z"/><path d="M8 1a7 7 0 1 0 4.95 11.95l.707.707A8.001 8.001 0 1 1 8 0z"/><path d="M7.5 3a.5.5 0 0 1 .5.5v5.21l3.248 1.856a.5.5 0 0 1-.496.868l-3.5-2A.5.5 0 0 1 7 9V3.5a.5.5 0 0 1 .5-.5"/></svg>`;
const keyIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="currentColor" aria-hidden="true" viewBox="0 0 16 16"><path d="M0 8a4 4 0 0 1 7.465-2H14a.5.5 0 0 1 .354.146l1.5 1.5a.5.5 0 0 1 0 .708l-1.5 1.5a.5.5 0 0 1-.708 0L13 9.207l-.646.647a.5.5 0 0 1-.708 0L11 9.207l-.646.647a.5.5 0 0 1-.708 0L9 9.207l-.646.647A.5.5 0 0 1 8 10h-.535A4 4 0 0 1 0 8m4-3a3 3 0 1 0 2.712 4.285A.5.5 0 0 1 7.163 9h.63l.853-.854a.5.5 0 0 1 .708 0l.646.647.646-.647a.5.5 0 0 1 .708 0l.646.647.646-.647a.5.5 0 0 1 .708 0l.646.647.793-.793-1-1h-6.63a.5.5 0 0 1-.451-.285A3 3 0 0 0 4 5"/><path d="M4 8a1 1 0 1 1-2 0 1 1 0 0 1 2 0"/></svg>`;

const el = {
	search: document.getElementById("users-search"),
	filterRole: document.getElementById("users-filter-role"),
	filterState: document.getElementById("users-filter-state"),
	reset: document.getElementById("users-reset"),
	refresh: document.getElementById("users-refresh"),
	readonly: document.getElementById("users-readonly"),
	table: document.getElementById("users-table"),
	tbody: document.getElementById("users-tbody"),
	summary: document.getElementById("users-summary"),
	logsDialog: document.getElementById("user-logs-dialog"),
	logsTitle: document.getElementById("user-logs-title"),
	logsBody: document.getElementById("user-logs-tbody"),
};

document.querySelector(".search-icon").innerHTML = icons.search;
el.refresh.innerHTML = icons.refresh;
for (const btn of el.table.querySelectorAll(".sort-btn")) btn.insertAdjacentHTML("beforeend", icons.sort);

let data = { users: [], roles: [], can_manage: false };
let loaded = false;

const params = readParams();
const state = {
	q: params.get("q") ?? "",
	role: params.get("role") ?? "",
	status: params.get("state") ?? "",
	sort: params.get("sort") ?? "created_at",
	dir: params.get("dir") === "asc" ? "asc" : "desc",
};
el.search.value = state.q;
el.filterState.value = state.status;

const byId = (id) => data.users.find((u) => String(u.user_id) === String(id));



async function load() {
	el.refresh.classList.add("is-spinning");
	try {
		data = await adminGet("/users");
	} catch (error) {
		el.refresh.classList.remove("is-spinning");
		el.tbody.innerHTML = emptyRow(COLSPAN, accessErrorHtml(error));
		translate();
		return;
	}
	el.refresh.classList.remove("is-spinning");
	for (const u of data.users) u._search = normalise(`${u.username} ${u.email}`);
	loaded = true;
	el.readonly.hidden = data.can_manage;
	fillRoleFilter();
	render();
}

function fillRoleFilter() {
	el.filterRole.innerHTML =
		`<option value="" data-traduction="admin.users.all_roles">All roles</option>` +
		data.roles.map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)}</option>`).join("");
	if (![...el.filterRole.options].some((o) => o.value === state.role)) state.role = "";
	el.filterRole.value = state.role;
}



function getVisible() {
	const needle = normalise(state.q);
	const rows = data.users.filter((u) => {
		if (needle && !u._search.includes(needle)) return false;
		if (state.role && String(u.role_id) !== state.role) return false;
		if (state.status === "pending" && u.approved) return false;
		if (state.status === "approved" && !u.approved) return false;
		if (state.status === "no2fa" && u.definitive) return false;
		if (state.status === "failures" && !(u.failed_30d > 0)) return false;
		return true;
	});
	const time = (v) => (v ? new Date(v).getTime() : 0);
	const sorters = {
		username: (a, b) => compareText(a.username, b.username),
		role: (a, b) => compareText(a.role ?? "~", b.role ?? "~") || compareText(a.username, b.username),
		approved: (a, b) => Number(a.approved) - Number(b.approved),
		definitive: (a, b) => Number(a.definitive) - Number(b.definitive),
		last_login: (a, b) => time(a.last_login) - time(b.last_login),
		failed_30d: (a, b) => a.failed_30d - b.failed_30d,
		created_at: (a, b) => time(a.created_at) - time(b.created_at),
	};
	const factor = state.dir === "asc" ? 1 : -1;
	return rows.sort((a, b) => factor * (sorters[state.sort] ?? sorters.created_at)(a, b) || compareText(a.username, b.username));
}



function roleCell(u) {
	if (!data.can_manage || u.is_self) return roleBadgeHtml(u.role);
	const options = data.roles.map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)}${r.is_default ? ` (${escapeHtml(t("admin.roles.default", "default"))})` : ""}</option>`).join("");
	return `<select class="select" data-type="role" data-value="${escapeHtml(u.role_id ?? "")}" aria-label="${escapeHtml(t("profil.account.role", "Role"))} : ${escapeHtml(u.username)}">${options}</select>`;
}

function rowHtml(u) {
	const id = escapeHtml(u.user_id);
	const manage = data.can_manage && !u.is_self;
	return `<tr data-id="${id}">
		<td>${userCellHtml(u, { self: u.is_self })}</td>
		<td>${roleCell(u)}</td>
		<td class="col-narrow">${
			manage
				? switchHtml({ checked: u.approved, label: `${t("admin.state.approved", "Approved")} : ${u.username}`, dataType: "approved" })
				: u.approved
					? `<span class="badge badge-success">${tr("admin.state.approved", "Approved")}</span>`
					: `<span class="badge badge-warning">${tr("admin.state.pending", "Pending")}</span>`
		}</td>
		<td class="col-narrow hide-sm">${
			u.definitive
				? `<span class="badge badge-success">${tr("admin.2fa.active", "Active")}</span>`
				: `<span class="badge badge-warning">${tr("admin.2fa.pending", "Not set up")}</span>`
		}</td>
		<td class="hide-sm nowrap">${
			u.last_login ? `<span title="${escapeHtml(formatDate(u.last_login))}">${escapeHtml(formatRelative(u.last_login))}</span>` : `<span class="muted">${tr("admin.never", "Never")}</span>`
		}</td>
		<td class="col-narrow col-num hide-sm">${
			u.failed_30d > 0 ? `<span class="badge badge-danger">${formatNumber(u.failed_30d)}</span>` : `<span class="muted">0</span>`
		}</td>
		<td class="hide-sm nowrap"><span title="${escapeHtml(formatDate(u.created_at))}">${escapeHtml(formatDate(u.created_at, { time: false }))}</span></td>
		<td class="col-actions"><div class="row-actions">
			<button type="button" class="btn-icon" data-action="logs" aria-label="${escapeHtml(t("profil.connection_logs", "Connection logs"))} : ${escapeHtml(u.username)}" title="${escapeHtml(t("profil.connection_logs", "Connection logs"))}">${historyIcon}</button>
			${
				manage
					? `<button type="button" class="btn-icon is-danger" data-action="reset-2fa" aria-label="${escapeHtml(t("admin.reset_2fa", "Reset 2FA"))} : ${escapeHtml(u.username)}" title="${escapeHtml(t("admin.reset_2fa", "Reset 2FA"))}">${keyIcon}</button>`
					: ""
			}
		</div></td>
	</tr>`;
}

function render() {
	if (!loaded) return;
	const rows = getVisible();
	if (data.users.length === 0) {
		el.tbody.innerHTML = emptyRow(COLSPAN, `<strong>${tr("admin.users.empty", "No account yet")}</strong>`);
	} else if (rows.length === 0) {
		el.tbody.innerHTML = emptyRow(
			COLSPAN,
			`<strong>${tr("ui.empty.no_match", "No result matches these filters")}</strong>
			<button type="button" class="btn btn-ghost btn-sm" data-action="reset">${tr("ui.filter.reset", "Reset filters")}</button>`
		);
	} else {
		el.tbody.innerHTML = rows.map(rowHtml).join("");
		for (const select of el.tbody.querySelectorAll('select[data-type="role"]')) select.value = select.dataset.value;
	}
	el.summary.innerHTML =
		rows.length === data.users.length
			? `<strong>${formatNumber(rows.length)}</strong> ${tr("admin.summary.accounts", "accounts")}`
			: `<strong>${formatNumber(rows.length)}</strong> ${tr("ui.summary.of", "of")} ${formatNumber(data.users.length)} ${tr("admin.summary.accounts", "accounts")}`;
	el.reset.hidden = !(state.q || state.role || state.status);
	writeParams({ q: state.q, role: state.role, state: state.status, sort: state.sort === "created_at" ? "" : state.sort, dir: state.dir === "desc" ? "" : state.dir });
	translate();
}



el.tbody.addEventListener("change", async (event) => {
	const row = event.target.closest("tr[data-id]");
	const user = row && byId(row.dataset.id);
	if (!user) return;

	if (event.target.dataset.type === "approved") {
		const input = event.target;
		input.disabled = true;
		row.classList.add("is-pending");
		const result = await adminSend("PUT", `/users/${encodeURIComponent(user.user_id)}/approved`, { approved: input.checked });
		input.disabled = false;
		row.classList.remove("is-pending");
		if (!result.ok) {
			input.checked = user.approved;
			toast(escapeHtml(messageOf(result)) || tr("ui.toast.error", "The server rejected the request."), { type: "error" });
			return;
		}
		user.approved = input.checked;
		toast(`<strong>${escapeHtml(user.username)}</strong> ${user.approved ? tr("admin.toast.approved", "approved.") : tr("admin.toast.unapproved", "no longer approved.")}`, { type: "success" });
		if (state.status) render();
	}

	if (event.target.dataset.type === "role") {
		const select = event.target;
		const role = data.roles.find((r) => String(r.id) === select.value);
		if (!role) return;
		const warning = role?.is_admin
			? `<p class="modal-warning">${tr("admin.role.admin_warning", "This role gives access to the administration.")}</p>`
			: "";
		const done = await askTwoFactor({
			bodyHtml: `<p>${tr("admin.role.confirm", "Change the role of this account:")}</p>
				<div class="modal-target">${escapeHtml(user.username)} : ${roleBadgeHtml(user.role)} → ${roleBadgeHtml(role.name)}</div>${warning}`,
			async onConfirm(code_2fa) {
				const result = await adminSend("PUT", `/users/${encodeURIComponent(user.user_id)}/role`, {
					role_id: Number(role.id),
					code_2fa,
				});
				return { ok: result.ok, message: messageOf(result) };
			},
		});
		if (!done) {
			select.value = String(user.role_id);
			return;
		}
		user.role_id = role.id;
		user.role = role.name;
		toast(`<strong>${escapeHtml(user.username)}</strong> → ${escapeHtml(role.name)}`, { type: "success" });
		render();
	}
});

el.tbody.addEventListener("click", async (event) => {
	const action = event.target.closest("[data-action]")?.dataset.action;
	if (action === "reset") return resetFilters();
	if (action === "retry") return load();
	const user = byId(event.target.closest("tr[data-id]")?.dataset.id);
	if (!user) return;

	if (action === "logs") return openLogs(user);

	if (action === "reset-2fa") {
		const done = await askTwoFactor({
			danger: true,
			confirmHtml: tr("admin.reset_2fa", "Reset 2FA"),
			bodyHtml: `<p>${tr("admin.reset_2fa.explain", "The current authenticator app of this account will stop working. A new QR code will be shown at its next login.")}</p>
				<div class="modal-target">${escapeHtml(user.username)}</div>`,
			async onConfirm(code_2fa) {
				const result = await adminSend("PUT", `/users/${encodeURIComponent(user.user_id)}/reset-2fa`, { code_2fa });
				return { ok: result.ok, message: messageOf(result) };
			},
		});
		if (!done) return;
		user.definitive = false;
		toast(`<strong>${escapeHtml(user.username)}</strong> : ${tr("admin.toast.reset_2fa", "2FA reset.")}`, { type: "success" });
		render();
	}
});

async function openLogs(user) {
	el.logsTitle.textContent = `${t("profil.connection_logs", "Connection logs")} : ${user.username}`;
	el.logsBody.innerHTML = skeletonRows(4, 4);
	el.logsDialog.showModal();
	try {
		const logs = await adminGet(`/users/${encodeURIComponent(user.user_id)}/connect-logs?limit=200`);
		el.logsBody.innerHTML =
			logs.length === 0
				? emptyRow(4, `<strong>${tr("profil.logs.empty", "No connection recorded yet")}</strong>`)
				: logs
						.map(
							(log) => `<tr>
								<td class="nowrap">${escapeHtml(formatDate(log.date))}</td>
								<td><span class="status-dot" data-tone="${statusTone(log.status)}">${escapeHtml(log.status)}</span></td>
								<td class="mono-cell">${escapeHtml(log.ip ?? "—")}</td>
								<td title="${escapeHtml(log.user_agent)}">${escapeHtml(describeUserAgent(log.user_agent))}</td>
							</tr>`
						)
						.join("");
	} catch (error) {
		el.logsBody.innerHTML = emptyRow(4, accessErrorHtml(error));
	}
	translate();
}

el.logsDialog.addEventListener("click", (event) => {
	if (event.target === el.logsDialog) el.logsDialog.close();
});



el.search.addEventListener(
	"input",
	debounce(() => {
		state.q = el.search.value;
		render();
	}, 120)
);
bindSearchShortcut(el.search);
el.filterRole.addEventListener("change", () => {
	state.role = el.filterRole.value;
	render();
});
el.filterState.addEventListener("change", () => {
	state.status = el.filterState.value;
	render();
});
function resetFilters() {
	Object.assign(state, { q: "", role: "", status: "" });
	el.search.value = "";
	el.filterRole.value = "";
	el.filterState.value = "";
	render();
}
el.reset.addEventListener("click", resetFilters);
el.refresh.addEventListener("click", load);
bindSortHeaders(el.table, state, render);

document.addEventListener("langchange", render);

el.tbody.innerHTML = skeletonRows(COLSPAN);
translate();
await load();
