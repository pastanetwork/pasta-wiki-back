// Catalogue des permissions : identifiants de perms.perms (postgres-init.sql), avec un code lisible et un groupe.
// Une permission présente en base mais absente d'ici reste gérable : elle apparaît avec son nom en base.
// Pour en ajouter une : l'insérer dans perms.perms, l'ajouter ici, puis l'utiliser avec verifPerm(token, id).

const PERMISSIONS = [
	{ id: 1, code: "dashboard.access", group: "administration" },
	{ id: 2, code: "categories.create", group: "categories" },
	{ id: 3, code: "categories.modify", group: "categories" },
	{ id: 4, code: "categories.delete", group: "categories" },
	{ id: 9, code: "categories.read_all", group: "categories" },
	{ id: 5, code: "articles.create", group: "articles" },
	{ id: 6, code: "articles.modify", group: "articles" },
	{ id: 7, code: "articles.delete", group: "articles" },
	{ id: 8, code: "articles.read_all", group: "articles" },
	{ id: 10, code: "admin.access", group: "administration" },
	{ id: 11, code: "users.read", group: "administration" },
];

const DEFAULT_ROLE_ID = 1;

const PERM = {
	ADMIN: 10,
	USERS_READ: 11,
};

function mergeCatalogue(dbPerms) {
	return dbPerms
		.map((row) => PERMISSIONS.find((p) => p.id === row.id) ?? { id: row.id, code: row.name, group: "other" })
		.sort((a, b) => a.id - b.id);
}

module.exports = { PERMISSIONS, PERM, DEFAULT_ROLE_ID, mergeCatalogue };
