import { api, escapeHtml, initials, messageOf, t, tr } from "/public/ui.js";

export const ADMIN_API = "/api/v1/users/admin";


export async function adminGet(path) {
	const result = await api("GET", `${ADMIN_API}${path}`);
	if (!result.ok) {
		const error = new Error(messageOf(result) || `HTTP ${result.status}`);
		error.status = result.status;
		throw error;
	}
	return result.data?.data;
}

export function adminSend(method, path, body) {
	return api(method, `${ADMIN_API}${path}`, body);
}


export function accessErrorHtml(error) {
	if (error?.status === 401 || error?.status === 403) {
		return `<strong>${tr("admin.forbidden", "You don't have access to this section")}</strong>
			<span>${tr("admin.forbidden_hint", "Ask an administrator to give your role the right permission.")}</span>`;
	}
	return `<strong>${tr("ui.load_error.generic", "Unable to load data from the server.")}</strong>
		<button type="button" class="btn btn-ghost btn-sm" data-action="retry">${tr("ui.retry", "Retry")}</button>`;
}



const PERM_FALLBACK = {
	"dashboard.access": "Dashboard access",
	"categories.create": "Create categories",
	"categories.modify": "Edit categories",
	"categories.delete": "Delete categories",
	"categories.read_all": "See hidden categories",
	"articles.create": "Create articles",
	"articles.modify": "Edit articles",
	"articles.delete": "Delete articles",
	"articles.read_all": "See hidden articles",
	"admin.access": "Administration access",
	"users.read": "See the account list",
};

export const PERM_GROUPS = {
	articles: ["admin.group.articles", "Articles"],
	categories: ["admin.group.categories", "Categories"],
	administration: ["admin.group.administration", "Administration"],
	other: ["admin.group.other", "Other"],
};

export const permLabel = (code) => t(`perm.${code}`, PERM_FALLBACK[code] ?? code);
export const permLabelHtml = (code) => tr(`perm.${code}`, PERM_FALLBACK[code] ?? code);

const ACTION_FALLBACK = {
	"article.create": "Article created",
	"article.move": "Article renamed or moved",
	"article.publish": "Article published",
	"article.hide": "Article hidden",
	"article.delete": "Article deleted",
	"category.create": "Category created",
	"category.move": "Category renamed or moved",
	"category.publish": "Category published",
	"category.hide": "Category hidden",
	"category.delete": "Category deleted",
	"user.role": "Role changed",
	"user.approve": "Account approved",
	"user.unapprove": "Approval withdrawn",
	"user.reset_2fa": "2FA reset",
	"user.modify_self": "Profile updated",
	"role.create": "Role created",
	"role.modify": "Role modified",
	"role.delete": "Role deleted",
};

export const actionLabelHtml = (action) => tr(`audit.action.${action}`, ACTION_FALLBACK[action] ?? action);

export function actionTone(action) {
	if (/\.delete$|unapprove|reset_2fa/.test(action)) return "danger";
	if (/\.create$|\.publish$|\.approve$/.test(action)) return "success";
	return "muted";
}



export function userCellHtml(user, { self = false } = {}) {
	return `<div class="user-cell">
		<span class="avatar" aria-hidden="true">${escapeHtml(initials(user.username))}</span>
		<span class="user-cell-names">
			<strong>${escapeHtml(user.username)}</strong>
			${self ? `<span class="badge">${tr("admin.you", "You")}</span>` : ""}
			<span class="cell-sub">${escapeHtml(user.email)}</span>
		</span>
	</div>`;
}

export function roleBadgeHtml(name) {
	return name
		? `<span class="badge badge-role">${escapeHtml(name)}</span>`
		: `<span class="badge">${tr("account.no_role", "No role")}</span>`;
}
