const { pool } = require("../../express_utils/postgres-connect");

async function run(query, params = []) {
	try {
		const result = await pool.query(query, params);
		return { code: 200, data: result.rows, rowCount: result.rowCount };
	} catch (error) {
		console.error(error);
		return { code: 500, data: error };
	}
}

async function transaction(steps) {
	const client = await pool.connect();
	try {
		await client.query("BEGIN");
		for (const [query, params] of steps) {
			await client.query(query, params);
		}
		await client.query("COMMIT");
		return { code: 200, data: "Success" };
	} catch (error) {
		await client.query("ROLLBACK").catch(() => {});
		console.error(error);
		return { code: 500, data: error };
	} finally {
		client.release();
	}
}

function getUsersOverview() {
	return run(`
		SELECT u.user_id, u.username, u.email, u.created_at, u.role_id, r.name AS role,
			COALESCE(u.definitive, false) AS definitive, COALESCE(u.approved, false) AS approved,
			(SELECT MAX(cl.date) FROM users.connexion_logs cl
				WHERE cl.user_id = u.user_id AND cl.status = 'SUCCESS') AS last_login,
			(SELECT COUNT(*) FROM users.connexion_logs cl
				WHERE cl.user_id = u.user_id AND cl.status <> 'SUCCESS'
				AND cl.date > NOW() - INTERVAL '30 days')::int AS failed_30d
		FROM users.users u
		LEFT JOIN perms.roles r ON u.role_id = r.id
		ORDER BY u.created_at DESC;`);
}

async function getUserById(user_id) {
	const result = await run(
		`SELECT u.user_id, u.username, u.email, u.role_id, r.name AS role
		FROM users.users u LEFT JOIN perms.roles r ON u.role_id = r.id
		WHERE u.user_id = $1 LIMIT 1;`,
		[user_id]
	);
	if (result.code !== 200) return result;
	if (result.data.length === 0) return { code: 404, data: "Not found" };
	return { code: 200, data: result.data[0] };
}

function getUserConnectLogs(user_id, limit) {
	return run(
		`SELECT email, user_agent, ip, status, date FROM users.connexion_logs
		WHERE user_id = $1 ORDER BY date DESC LIMIT $2;`,
		[user_id, limit]
	);
}

function setUserRole(user_id, role_id) {
	return run("UPDATE users.users SET role_id = $2 WHERE user_id = $1;", [user_id, role_id]);
}

function setUserApproved(user_id, approved) {
	return run("UPDATE users.users SET approved = $2 WHERE user_id = $1;", [user_id, approved]);
}

function resetUser2FA(user_id, encrypted_key) {
	return run("UPDATE users.users SET key_2fa = $2, definitive = false WHERE user_id = $1;", [user_id, encrypted_key]);
}

function getConnectLogs({ days, status, limit }) {
	return run(
		`SELECT cl.email, cl.user_agent, cl.ip, cl.status, cl.date, u.username, u.user_id
		FROM users.connexion_logs cl
		LEFT JOIN users.users u ON u.user_id = cl.user_id
		WHERE cl.date > NOW() - make_interval(days => $1)
			AND ($2::text IS NULL OR cl.status = $2)
		ORDER BY cl.date DESC
		LIMIT $3;`,
		[days, status, limit]
	);
}

function getPerms() {
	return run("SELECT id, name FROM perms.perms ORDER BY id;");
}

function getRolesWithPerms() {
	return run(`
		SELECT r.id, r.name,
			COALESCE(array_agg(rp.perm_id ORDER BY rp.perm_id) FILTER (WHERE rp.perm_id IS NOT NULL), '{}') AS perms,
			(SELECT COUNT(*) FROM users.users u WHERE u.role_id = r.id)::int AS users_count
		FROM perms.roles r
		LEFT JOIN perms.roles_perms rp ON rp.role_id = r.id
		GROUP BY r.id, r.name
		ORDER BY r.id;`);
}

async function createRole(name, perms) {
	const created = await run("INSERT INTO perms.roles (name) VALUES ($1) RETURNING id;", [name]);
	if (created.code !== 200) return created;
	const id = created.data[0].id;
	if (perms.length > 0) {
		const inserted = await run(
			"INSERT INTO perms.roles_perms (role_id, perm_id) SELECT $1, unnest($2::int[]);",
			[id, perms]
		);
		if (inserted.code !== 200) return inserted;
	}
	return { code: 200, data: { id } };
}

function updateRole(id, name, perms) {
	const steps = [
		["UPDATE perms.roles SET name = $2 WHERE id = $1;", [id, name]],
		["DELETE FROM perms.roles_perms WHERE role_id = $1;", [id]],
	];
	if (perms.length > 0) {
		steps.push(["INSERT INTO perms.roles_perms (role_id, perm_id) SELECT $1, unnest($2::int[]);", [id, perms]]);
	}
	return transaction(steps);
}

function deleteRole(id) {
	return transaction([
		["DELETE FROM perms.roles_perms WHERE role_id = $1;", [id]],
		["DELETE FROM perms.roles WHERE id = $1;", [id]],
	]);
}

function insertAudit({ actor_id, actor_name, action, target_type, target, details, ip }) {
	return run(
		`INSERT INTO admin.audit_logs (actor_id, actor_name, action, target_type, target, details, ip)
		VALUES ($1, $2, $3, $4, $5, $6, $7);`,
		[actor_id == null ? null : String(actor_id), actor_name, action, target_type, target, details ?? null, ip]
	);
}

function getAudit({ limit, action, days }) {
	return run(
		`SELECT a.id, a.actor_id, COALESCE(u.username, a.actor_name) AS actor_name, a.action, a.target_type,
			a.target, a.details, a.ip, a.date
		FROM admin.audit_logs a
		LEFT JOIN users.users u ON u.user_id::text = a.actor_id
		WHERE a.date > NOW() - make_interval(days => $3)
			AND ($2::text IS NULL OR a.action LIKE $2 || '%')
		ORDER BY a.date DESC
		LIMIT $1;`,
		[limit, action, days]
	);
}

module.exports = {
	getPerms,
	getUsersOverview,
	getUserById,
	getUserConnectLogs,
	setUserRole,
	setUserApproved,
	resetUser2FA,
	getConnectLogs,
	getRolesWithPerms,
	createRole,
	updateRole,
	deleteRole,
	insertAudit,
	getAudit,
};
