import { renderBars } from "/public/apexCharts.js";
import { fetchData } from "/public/global.js";
import {
	ACCOUNT_RULES,
	api,
	askTwoFactor,
	debounce,
	describeUserAgent,
	emptyRow,
	escapeHtml,
	formatDate,
	formatNumber,
	formatRelative,
	icons,
	initials,
	isPasswordValid,
	messageOf,
	notify,
	passwordChecklistHtml,
	skeletonRows,
	statusTone,
	t,
	toast,
	tr,
	translate,
	updatePasswordChecklist,
} from "/public/ui.js";

const PAGE_SIZE = 25;
const CHART_DAYS = 30;

const el = {
	avatar: document.getElementById("profil-avatar"),
	username: document.getElementById("profil-username"),
	email: document.getElementById("profil-email"),
	role: document.getElementById("profil-role"),
	created: document.getElementById("profil-created-at"),
	createdRelative: document.getElementById("profil-created-relative"),
	lastLogin: document.getElementById("profil-last-login"),
	disconnect: document.getElementById("disconnect-user"),

	form: document.getElementById("profil-edit-form"),
	newUsername: document.getElementById("profil-edit-username"),
	usernameHint: document.getElementById("profil-edit-username-hint"),
	newEmail: document.getElementById("profil-edit-email"),
	emailHint: document.getElementById("profil-edit-email-hint"),
	password: document.getElementById("profil-edit-password"),
	confirm: document.getElementById("profil-edit-password-confirm"),
	confirmHint: document.getElementById("profil-edit-password-confirm-hint"),
	rulesSlot: document.getElementById("profil-pw-rules-slot"),
	log: document.getElementById("profil-modif-log"),
	reset: document.getElementById("profil-edit-reset"),
	submit: document.getElementById("send-profil-modif"),

	logsTotal: document.getElementById("logs-total"),
	logsSuccess: document.getElementById("logs-success"),
	logsFailure: document.getElementById("logs-failure"),
	logsIps: document.getElementById("logs-ips"),
	logsChart: document.getElementById("logs-chart"),
	logsSearch: document.getElementById("logs-search"),
	logsFilter: document.getElementById("logs-filter"),
	logsBody: document.getElementById("connect-log-tbody"),
	logsSummary: document.getElementById("logs-summary"),
	logsMore: document.getElementById("logs-more"),
};

document.getElementById("logs-search-icon").innerHTML = icons.search;
el.rulesSlot.innerHTML = passwordChecklistHtml("profil-pw-rules");
const rulesList = document.getElementById("profil-pw-rules");

let profile = null;
let logs = [];
let shown = PAGE_SIZE;
let chart = null;

/* ── Chargement ── */

async function loadProfile() {
	try {
		const result = await fetchData("/api/v1/users/get-infos");
		if (result.code !== 200) throw new Error(result.msg);
		profile = result.msg;
	} catch (error) {
		console.error("Erreur lors du chargement du profil :", error);
		notify.loadError();
		return;
	}
	renderIdentity();
}

async function loadLogs() {
	// Sans aucune connexion enregistrée, l'API répond 404 : c'est une liste vide.
	const response = await fetch("/api/v1/users/get-connect-logs").catch(() => null);
	const payload = response?.ok ? await response.json().catch(() => null) : null;
	logs = Array.isArray(payload?.msg) ? payload.msg : [];
	logs.sort((a, b) => new Date(b.date) - new Date(a.date));
	renderIdentity();
	renderLogStats();
	renderLogs();
}

/* ── Identité ── */

function renderIdentity() {
	if (!profile) return;
	el.avatar.textContent = initials(profile.username);
	el.username.textContent = profile.username;
	el.email.textContent = profile.email;
	el.role.innerHTML = profile.role
		? `<span class="badge badge-role">${escapeHtml(profile.role)}</span>`
		: `<span class="muted">${tr("account.no_role", "No role")}</span>`;
	el.created.textContent = formatDate(profile.created_at, { time: false });
	el.createdRelative.textContent = formatRelative(profile.created_at);

	const lastSuccess = logs.find((log) => statusTone(log.status) === "success");
	el.lastLogin.innerHTML = lastSuccess
		? `${escapeHtml(formatDate(lastSuccess.date))}<span class="cell-sub">${escapeHtml(describeUserAgent(lastSuccess.user_agent))} · ${escapeHtml(lastSuccess.ip ?? "")}</span>`
		: "—";
	el.newUsername.placeholder = profile.username;
	el.newEmail.placeholder = profile.email;
	translate();
}

/* ── Historique ── */

function renderLogStats() {
	const success = logs.filter((log) => statusTone(log.status) === "success").length;
	el.logsTotal.textContent = formatNumber(logs.length);
	el.logsSuccess.textContent = formatNumber(success);
	el.logsFailure.textContent = formatNumber(logs.length - success);
	el.logsIps.textContent = formatNumber(new Set(logs.map((log) => log.ip)).size);
	renderChart();
}

function renderChart() {
	chart?.chart?.destroy();
	el.logsChart.innerHTML = "";

	const days = [];
	const today = new Date();
	today.setHours(0, 0, 0, 0);
	for (let i = CHART_DAYS - 1; i >= 0; i--) {
		const day = new Date(today);
		day.setDate(today.getDate() - i);
		days.push(day);
	}
	const keyOf = (date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
	const index = new Map(days.map((d, i) => [keyOf(d), i]));
	const success = days.map(() => 0);
	const failure = days.map(() => 0);
	for (const log of logs) {
		const i = index.get(keyOf(new Date(log.date)));
		if (i === undefined) continue;
		statusTone(log.status) === "success" ? success[i]++ : failure[i]++;
	}

	const dayFormat = new Intl.DateTimeFormat(document.documentElement.lang || undefined, { day: "numeric", month: "short" });
	chart = renderBars(el.logsChart, {
		categories: days.map((d) => dayFormat.format(d)),
		series: [
			{ name: t("profil.logs.success", "Successful"), data: success, color: "#fdd92d" },
			{ name: t("profil.logs.failure", "Failed"), data: failure, color: "#eb6263" },
		],
		stacked: true,
		height: 220,
		emptyText: t("profil.logs.none_30d", "No connection in the last 30 days"),
		table: {
			summary: t("ui.chart.show_data", "Show data"),
			columns: [t("profil.c_logs.time", "Date"), t("profil.logs.success", "Successful"), t("profil.logs.failure", "Failed")],
		},
	});
	translate();
}

function visibleLogs() {
	const needle = el.logsSearch.value.trim().toLowerCase();
	const tone = el.logsFilter.value;
	return logs.filter((log) => {
		if (tone && statusTone(log.status) !== tone) return false;
		if (!needle) return true;
		return [log.ip, log.email, log.user_agent, describeUserAgent(log.user_agent)].some((v) =>
			String(v ?? "").toLowerCase().includes(needle)
		);
	});
}

function renderLogs() {
	const rows = visibleLogs();
	if (logs.length === 0) {
		el.logsBody.innerHTML = emptyRow(5, `<strong>${tr("profil.logs.empty", "No connection recorded yet")}</strong>`);
	} else if (rows.length === 0) {
		el.logsBody.innerHTML = emptyRow(5, `<strong>${tr("ui.empty.no_match", "No result matches these filters")}</strong>`);
	} else {
		el.logsBody.innerHTML = rows
			.slice(0, shown)
			.map((log) => {
				const tone = statusTone(log.status);
				return `<tr>
					<td><span title="${escapeHtml(formatRelative(log.date))}">${escapeHtml(formatDate(log.date))}</span></td>
					<td><span class="status-dot" data-tone="${tone}">${escapeHtml(log.status)}</span></td>
					<td class="mono-cell">${escapeHtml(log.ip ?? "—")}</td>
					<td class="ua-cell" title="${escapeHtml(log.user_agent)}">${escapeHtml(describeUserAgent(log.user_agent))}</td>
					<td class="hide-sm">${escapeHtml(log.email)}</td>
				</tr>`;
			})
			.join("");
	}
	const count = Math.min(shown, rows.length);
	el.logsSummary.innerHTML =
		rows.length === 0 ? "" : `<strong>${formatNumber(count)}</strong> ${tr("ui.summary.of", "of")} ${formatNumber(rows.length)}`;
	el.logsMore.hidden = rows.length <= shown;
	translate();
}

el.logsSearch.addEventListener(
	"input",
	debounce(() => {
		shown = PAGE_SIZE;
		renderLogs();
	}, 120)
);
el.logsFilter.addEventListener("change", () => {
	shown = PAGE_SIZE;
	renderLogs();
});
el.logsMore.addEventListener("click", () => {
	shown += PAGE_SIZE;
	renderLogs();
});

/* ── Modification du profil ── */

function readForm() {
	return {
		username: el.newUsername.value.trim(),
		email: el.newEmail.value.trim(),
		password: el.password.value,
		confirm: el.confirm.value,
	};
}

// Validation identique au serveur (joi-schemas.js), affichée au fil de la saisie.
function validateForm({ showAll = false } = {}) {
	const values = readForm();
	let valid = true;

	const usernameBad = values.username !== "" && !ACCOUNT_RULES.username.test(values.username);
	el.usernameHint.dataset.state = usernameBad ? "error" : "";
	el.newUsername.setAttribute("aria-invalid", String(usernameBad));
	if (usernameBad) valid = false;

	let emailMessage = "";
	if (values.email !== "") {
		if (values.email.length > ACCOUNT_RULES.emailMax) emailMessage = t("account.email.too_long", "32 characters maximum.");
		else if (!el.newEmail.validity.valid) emailMessage = t("connect.error.email", "This email address is not valid.");
		else if (values.email === profile?.email) emailMessage = t("account.email.same", "This is already your email address.");
	}
	el.emailHint.textContent = emailMessage;
	el.newEmail.setAttribute("aria-invalid", String(Boolean(emailMessage)));
	if (emailMessage) valid = false;

	el.rulesSlot.hidden = values.password === "";
	updatePasswordChecklist(rulesList, values.password);
	if (values.password !== "" && !isPasswordValid(values.password)) valid = false;

	const mismatch = (values.password !== "" || values.confirm !== "") && values.password !== values.confirm;
	const showMismatch = mismatch && (showAll || values.confirm !== "");
	el.confirmHint.textContent = showMismatch ? t("connect.error.mismatch", "The passwords don't match.") : "";
	el.confirm.setAttribute("aria-invalid", String(showMismatch));
	if (mismatch) valid = false;

	const filled = values.username !== "" || values.email !== "" || values.password !== "";
	el.submit.disabled = !filled || !valid;
	el.reset.disabled = !filled && values.confirm === "";
	return filled && valid;
}

for (const input of [el.newUsername, el.newEmail, el.password, el.confirm]) {
	input.addEventListener("input", () => {
		el.log.hidden = true;
		validateForm();
	});
}

el.form.addEventListener("reset", () => {
	setTimeout(() => {
		el.log.hidden = true;
		validateForm();
	});
});

function showLog(text, type) {
	el.log.textContent = text;
	el.log.dataset.type = type;
	el.log.hidden = false;
}

el.form.addEventListener("submit", async (event) => {
	event.preventDefault();
	if (!validateForm({ showAll: true })) return;

	const values = readForm();
	const changes = [];
	if (values.username) changes.push(`${tr("profil.edit.new_username", "New username")} : <strong>${escapeHtml(values.username)}</strong>`);
	if (values.email) changes.push(`${tr("profil.edit.new_email", "New email")} : <strong>${escapeHtml(values.email)}</strong>`);
	if (values.password) changes.push(tr("account.password.changed", "New password"));

	let outcome = null;
	await askTwoFactor({
		bodyHtml: `<p>${tr("profil.alert.changes", "The following changes will be applied:")}</p>
			<ul class="modal-list">${changes.map((c) => `<li>${c}</li>`).join("")}</ul>`,
		async onConfirm(code_2fa) {
			const result = await api("PUT", "/api/v1/users/modify", {
				username: values.username,
				email: values.email,
				password: values.password,
				code_2fa,
			});
			// Seul un code refusé garde la boîte ouverte ; les autres erreurs s'affichent dans le formulaire.
			if (result.status === 401) return { ok: false, message: t("connect.error.code_rejected", "This code was rejected. Wait for the next one and try again.") };
			if (result.status === 429) return { ok: false, message: messageOf(result) };
			outcome = result;
			return { ok: true };
		},
	});
	if (!outcome) return;

	if (!outcome.ok) {
		showLog(messageOf(outcome) || t("connect.error.generic", "Something went wrong. Please try again."), "error");
		return;
	}

	el.form.reset();
	showLog(t("profil.edit.log_updated_ok", "Your profile has been updated."), "success");
	toast(tr("profil.edit.log_updated_ok", "Your profile has been updated."), { type: "success" });

	// Le jeton de session contient l'adresse : après un changement, il faut se reconnecter.
	if (values.email) {
		toast(tr("profil.edit.relogin", "Your email changed: please sign in again."), { duration: 0 });
		setTimeout(signOut, 2500);
		return;
	}
	await loadProfile();
});

/* ── Déconnexion ── */

async function signOut() {
	el.disconnect.disabled = true;
	el.disconnect.setAttribute("aria-busy", "true");
	try {
		await fetch("/api/v1/users/delete-auth-cookie");
	} catch (error) {
		console.error("Erreur lors de la déconnexion :", error);
	}
	window.location.replace("/connect");
}

el.disconnect.addEventListener("click", signOut);

/* ── Mot de passe visible ── */

const eyeIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="currentColor" aria-hidden="true" viewBox="0 0 16 16"><path d="M16 8s-3-5.5-8-5.5S0 8 0 8s3 5.5 8 5.5S16 8 16 8M1.173 8a13 13 0 0 1 1.66-2.043C4.12 4.668 5.88 3.5 8 3.5s3.879 1.168 5.168 2.457A13 13 0 0 1 14.828 8q-.086.13-.195.288c-.335.48-.83 1.12-1.465 1.755C11.879 11.332 10.119 12.5 8 12.5s-3.879-1.168-5.168-2.457A13 13 0 0 1 1.172 8z"/><path d="M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M4.5 8a3.5 3.5 0 1 1 7 0 3.5 3.5 0 0 1-7 0"/></svg>`;
for (const toggle of document.querySelectorAll(".password-toggle")) {
	toggle.innerHTML = eyeIcon;
	toggle.addEventListener("click", () => {
		const input = document.getElementById(toggle.dataset.target);
		const visible = input.type === "password";
		input.type = visible ? "text" : "password";
		toggle.setAttribute("aria-pressed", String(visible));
		const key = visible ? "connect.password.hide" : "connect.password.show";
		toggle.dataset.traductionAriaLabel = key;
		toggle.setAttribute("aria-label", t(key, visible ? "Hide password" : "Show password"));
	});
}

/* ── Démarrage ── */

document.addEventListener("langchange", () => {
	renderIdentity();
	renderLogStats();
	renderLogs();
});

el.logsBody.innerHTML = skeletonRows(5, 4);
validateForm();
translate();
await loadProfile();
await loadLogs();
