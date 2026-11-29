import {
	askTwoFactor,
	emptyRow,
	escapeHtml,
	formatNumber,
	icons,
	messageOf,
	normalise,
	t,
	toast,
	tr,
	translate,
} from "/public/ui.js";
import { PERM_GROUPS, accessErrorHtml, adminGet, adminSend, permLabelHtml } from "/administration/admin.js";

const ADMIN_CODE = "admin.access";

const el = {
	thead: document.getElementById("roles-thead"),
	tbody: document.getElementById("roles-tbody"),
	create: document.getElementById("role-create"),
	saveBar: document.getElementById("roles-save-bar"),
	changesCount: document.getElementById("roles-changes-count"),
	discard: document.getElementById("roles-discard"),
	save: document.getElementById("roles-save"),
	nameDialog: document.getElementById("role-name-dialog"),
	nameForm: document.getElementById("role-name-form"),
	nameTitle: document.getElementById("role-name-title"),
	nameInput: document.getElementById("role-name-input"),
	nameHint: document.getElementById("role-name-hint"),
	templateField: document.getElementById("role-template-field"),
	template: document.getElementById("role-template"),
};

document.getElementById("role-create-icon").innerHTML = icons.plus;

let roles = [];
let permissions = [];
let draft = new Map();

const adminPermId = () => permissions.find((p) => p.code === ADMIN_CODE)?.id;
const known = (ids) => ids.filter((id) => permissions.some((p) => p.id === id));

async function load() {
	try {
		const data = await adminGet("/roles");
		roles = data.roles;
		permissions = data.permissions;
	} catch (error) {
		el.thead.innerHTML = "";
		el.tbody.innerHTML = emptyRow(1, accessErrorHtml(error));
		el.create.hidden = true;
		translate();
		return;
	}
	draft = new Map(roles.map((r) => [r.id, new Set(known(r.perms))]));
	render();
}

function changes() {
	const list = [];
	for (const role of roles) {
		const before = new Set(known(role.perms));
		const after = draft.get(role.id);
		const added = [...after].filter((p) => !before.has(p));
		const removed = [...before].filter((p) => !after.has(p));
		if (added.length || removed.length) list.push({ role, added, removed, perms: [...after] });
	}
	return list;
}

function updateSaveBar() {
	const pending = changes();
	const count = pending.reduce((n, c) => n + c.added.length + c.removed.length, 0);
	el.saveBar.hidden = count === 0;
	el.changesCount.textContent = formatNumber(count);
	for (const cell of el.tbody.querySelectorAll("td[data-role]")) {
		const role = roles.find((r) => String(r.id) === cell.dataset.role);
		const perm = Number(cell.dataset.perm);
		const was = known(role.perms).includes(perm);
		cell.classList.toggle("is-changed", was !== draft.get(role.id).has(perm));
	}
}

function render() {
	if (roles.length === 0) {
		el.thead.innerHTML = "";
		el.tbody.innerHTML = emptyRow(1, `<strong>${tr("admin.roles.empty", "No role yet")}</strong>`);
		translate();
		return;
	}

	el.thead.innerHTML = `<tr>
		<th scope="col" data-traduction="admin.roles.permission">Permission</th>
		${roles
			.map((role) => {
				const locked = role.users_count > 0 || role.is_default;
				const lockReason = role.is_default
					? t("admin.roles.default_locked", "New accounts get this role: it can't be deleted.")
					: t("admin.roles.delete_locked", "Move its accounts to another role first.");
				return `<th scope="col" data-role="${escapeHtml(role.id)}">
					<div class="role-head">
						<span class="role-head-name">${escapeHtml(role.name)}</span>
						<span class="role-head-meta">${formatNumber(role.users_count)} ${tr("admin.summary.accounts", "accounts")}</span>
						${role.is_own ? `<span class="badge">${tr("admin.roles.yours", "Your role")}</span>` : ""}
						${role.is_default ? `<span class="badge badge-role">${tr("admin.roles.default", "default")}</span>` : ""}
						<span class="role-head-actions">
							<button type="button" class="btn-icon" data-action="rename" aria-label="${escapeHtml(t("admin.roles.rename", "Rename"))} : ${escapeHtml(role.name)}" title="${escapeHtml(t("admin.roles.rename", "Rename"))}">${icons.pen}</button>
							<button type="button" class="btn-icon is-danger" data-action="delete" ${locked ? "disabled" : ""}
								aria-label="${escapeHtml(t("ui.bulk.delete", "Delete"))} : ${escapeHtml(role.name)}"
								title="${escapeHtml(locked ? lockReason : t("ui.bulk.delete", "Delete"))}">${icons.trash}</button>
						</span>
					</div>
				</th>`;
			})
			.join("")}
	</tr>`;

	let body = "";
	for (const [group, [key, fallback]] of Object.entries(PERM_GROUPS)) {
		const perms = permissions.filter((p) => p.group === group);
		if (perms.length === 0) continue;
		body += `<tr class="perm-group-row"><th colspan="${roles.length + 1}" scope="colgroup">${tr(key, fallback)}</th></tr>`;
		for (const perm of perms) {
			body += `<tr>
				<th scope="row">${permLabelHtml(perm.code)}<span class="perm-code">${escapeHtml(perm.code)}</span></th>
				${roles
					.map((role) => {
						const checked = draft.get(role.id).has(perm.id);
						const locked = role.is_own && perm.code === ADMIN_CODE && checked;
						return `<td data-role="${escapeHtml(role.id)}" data-perm="${perm.id}">
							<input type="checkbox" ${checked ? "checked" : ""} ${locked ? "disabled" : ""}
								aria-label="${escapeHtml(role.name)} : ${escapeHtml(t(`perm.${perm.code}`, perm.code))}"
								${locked ? `title="${escapeHtml(t("admin.roles.own_admin_locked", "You can't remove the administration access from your own role."))}"` : ""}>
						</td>`;
					})
					.join("")}
			</tr>`;
		}
	}
	el.tbody.innerHTML = body;
	updateSaveBar();
	translate();
}

el.tbody.addEventListener("change", (event) => {
	const cell = event.target.closest("td[data-role]");
	if (!cell) return;
	const role = roles.find((r) => String(r.id) === cell.dataset.role);
	const set = draft.get(role.id);
	const perm = Number(cell.dataset.perm);
	event.target.checked ? set.add(perm) : set.delete(perm);
	updateSaveBar();
});

el.discard.addEventListener("click", () => {
	draft = new Map(roles.map((r) => [r.id, new Set(known(r.perms))]));
	render();
});

const permNames = (ids) => ids.map((id) => permLabelHtml(permissions.find((p) => p.id === id)?.code ?? String(id))).join(", ");

el.save.addEventListener("click", async () => {
	const pending = changes();
	if (pending.length === 0) return;

	const removesAdmin = pending.some((c) => c.removed.includes(adminPermId()));
	const errors = [];
	const done = await askTwoFactor({
		bodyHtml: `<p>${tr("admin.roles.confirm_changes", "The following permissions will change:")}</p>
			<ul class="modal-list">${pending
				.map(
					(c) => `<li><strong>${escapeHtml(c.role.name)}</strong>
						${c.added.length ? `<br><span class="status-dot" data-tone="success">+ ${permNames(c.added)}</span>` : ""}
						${c.removed.length ? `<br><span class="status-dot" data-tone="failure">− ${permNames(c.removed)}</span>` : ""}</li>`
				)
				.join("")}</ul>
			${removesAdmin ? `<p class="modal-warning">${tr("admin.roles.admin_removed_warning", "Some accounts will lose access to the administration.")}</p>` : ""}`,
		async onConfirm(code_2fa) {
			errors.length = 0;
			for (const change of pending) {
				const result = await adminSend("PUT", `/roles/${encodeURIComponent(change.role.id)}`, {
					name: change.role.name,
					perms: change.perms,
					code_2fa,
				});
				if (result.status === 401) return { ok: false, message: messageOf(result) };
				if (!result.ok) errors.push(`${change.role.name} : ${messageOf(result) || result.status}`);
			}
			return { ok: true };
		},
	});
	if (!done) return;

	if (errors.length) toast(errors.map(escapeHtml).join("<br>"), { type: "error", duration: 9000 });
	else toast(tr("admin.toast.roles_saved", "Permissions saved."), { type: "success" });
	await load();
});

let nameMode = null;

function openNameDialog(mode) {
	nameMode = mode;
	const creating = mode.type === "create";
	el.nameTitle.innerHTML = creating ? tr("admin.roles.new", "New role") : tr("admin.roles.rename", "Rename");
	el.nameInput.value = creating ? "" : mode.role.name;
	el.nameHint.textContent = "";
	el.templateField.hidden = !creating;
	if (creating) {
		el.template.innerHTML =
			`<option value="" data-traduction="admin.roles.template_empty">No permission</option>` +
			roles.map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)}</option>`).join("");
	}
	translate();
	el.nameDialog.showModal();
	el.nameInput.select();
}

function validateName() {
	const name = el.nameInput.value.trim();
	let message = "";
	if (name.length < 2) message = t("admin.roles.name_short", "At least 2 characters.");
	else if (roles.some((r) => normalise(r.name) === normalise(name) && r !== nameMode?.role)) {
		message = t("admin.roles.name_taken", "A role with this name already exists.");
	}
	el.nameHint.textContent = message;
	el.nameInput.setAttribute("aria-invalid", String(Boolean(message)));
	return !message;
}

el.nameInput.addEventListener("input", validateName);
el.nameDialog.addEventListener("click", (event) => {
	if (event.target === el.nameDialog) el.nameDialog.close();
});

el.nameForm.addEventListener("submit", async (event) => {
	if (event.submitter?.value !== "confirm") return;
	event.preventDefault();
	if (!validateName()) return;
	const name = el.nameInput.value.trim();
	const mode = nameMode;
	el.nameDialog.close();

	if (mode.type === "create") {
		const template = roles.find((r) => String(r.id) === el.template.value);
		const perms = template ? known(template.perms) : [];
		const done = await askTwoFactor({
			bodyHtml: `<p>${tr("admin.roles.confirm_create", "Create this role:")}</p>
				<div class="modal-target">${escapeHtml(name)}</div>
				${perms.length ? `<p class="small muted">${permNames(perms)}</p>` : ""}`,
			async onConfirm(code_2fa) {
				const result = await adminSend("POST", "/roles", { name, perms, code_2fa });
				return { ok: result.ok, message: messageOf(result) };
			},
		});
		if (done) toast(`<strong>${escapeHtml(name)}</strong> ${tr("ui.toast.created_plain", "created.")}`, { type: "success" });
	} else {
		const done = await askTwoFactor({
			bodyHtml: `<div class="modal-target">${escapeHtml(mode.role.name)} → ${escapeHtml(name)}</div>`,
			async onConfirm(code_2fa) {
				const result = await adminSend("PUT", `/roles/${encodeURIComponent(mode.role.id)}`, {
					name,
					perms: known(mode.role.perms),
					code_2fa,
				});
				return { ok: result.ok, message: messageOf(result) };
			},
		});
		if (done) toast(tr("ui.toast.saved", "Changes saved."), { type: "success" });
	}
	await load();
});

el.create.addEventListener("click", () => openNameDialog({ type: "create" }));

el.thead.addEventListener("click", async (event) => {
	const action = event.target.closest("[data-action]")?.dataset.action;
	const role = roles.find((r) => String(r.id) === event.target.closest("th[data-role]")?.dataset.role);
	if (!role) return;
	if (action === "rename") openNameDialog({ type: "rename", role });
	if (action === "delete") {
		const done = await askTwoFactor({
			danger: true,
			confirmHtml: tr("ui.bulk.delete", "Delete"),
			bodyHtml: `<p>${tr("alert.delete.msg.are_u_sure_u_want_to_del", "Are you sure you want to delete:")}</p>
				<div class="modal-target">${escapeHtml(role.name)}</div>`,
			async onConfirm(code_2fa) {
				const result = await adminSend("DELETE", `/roles/${encodeURIComponent(role.id)}`, { code_2fa });
				return { ok: result.ok, message: messageOf(result) };
			},
		});
		if (done) {
			toast(`<strong>${escapeHtml(role.name)}</strong> ${tr("ui.toast.deleted", "deleted.")}`, { type: "success" });
			await load();
		}
	}
});

el.tbody.addEventListener("click", (event) => {
	if (event.target.closest('[data-action="retry"]')) load();
});

window.addEventListener("beforeunload", (event) => {
	if (changes().length > 0) {
		event.preventDefault();
		event.returnValue = "";
	}
});

document.addEventListener("langchange", render);
translate();
await load();
