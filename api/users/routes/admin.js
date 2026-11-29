const { Router } = require("express");
const Joi = require("joi");

const User = require("../User");
const { checkJWT, verifPerm } = require("../../../express_utils/utils");
const { encrypt } = require("../../../express_utils/encryption");
const { PERM, DEFAULT_ROLE_ID, mergeCatalogue } = require("../permissions");
const { audit } = require("../audit");
const sql = require("../admin_sql_requests");

const router = Router();

const DB_ERROR = "Error : Something went wrong with the database";

function requirePerm(perm_id) {
	return async (req, res, next) => {
		const session = checkJWT(req.cookies.authToken);
		if (!session.ok) return res.status(401).json({ data: "Unauthorized" });
		if (!(await verifPerm(req.cookies.authToken, perm_id))) return res.status(403).json({ data: "Forbidden" });
		req.session = session.user;
		next();
	};
}

const isSelf = (req, user_id) => String(req.session.user_id) === String(user_id);

async function check2FA(req, code) {
	if (!/^\d{6}$/.test(String(code ?? ""))) return false;
	const actor = new User({
		email: req.session.email,
		user_id: req.session.user_id,
		useragent: req.headers["user-agent"],
		ip: req.headers["x-forwarded-for"],
	});
	const result = await actor.verify2FACode(String(code));
	return result.ok;
}

function validate(schema, value) {
	const { error, value: clean } = schema.validate(value, { abortEarly: true, stripUnknown: true });
	return error ? { error: `Error : Invalid inputs.\n${error.details[0].message}` } : { value: clean };
}

const hasAdmin = (perms) => perms.map(Number).includes(PERM.ADMIN);

function countAdminsAfter(roles, users, { userId = null, newRoleId = null, roleId = null, newPerms = null } = {}) {
	const permsOf = (id) => {
		if (roleId !== null && String(id) === String(roleId)) return newPerms ?? [];
		return roles.find((r) => String(r.id) === String(id))?.perms ?? [];
	};
	return users.filter((u) => {
		const role = userId !== null && String(u.user_id) === String(userId) ? newRoleId : u.role_id;
		return role !== null && hasAdmin(permsOf(role));
	}).length;
}

async function knownPermIds() {
	const perms = await sql.getPerms();
	return perms.code === 200 ? new Set(perms.data.map((p) => p.id)) : null;
}

async function loadRolesAndUsers() {
	const [roles, users] = await Promise.all([sql.getRolesWithPerms(), sql.getUsersOverview()]);
	if (roles.code !== 200 || users.code !== 200) return null;
	return { roles: roles.data, users: users.data };
}

router.get("/users", requirePerm(PERM.USERS_READ), async (req, res) => {
	const [users, roles] = await Promise.all([sql.getUsersOverview(), sql.getRolesWithPerms()]);
	if (users.code !== 200 || roles.code !== 200) return res.status(500).json({ data: DB_ERROR });

	const canManage = await verifPerm(req.cookies.authToken, PERM.ADMIN);
	res.status(200).json({
		data: {
			can_manage: Boolean(canManage),
			users: users.data.map((u) => ({ ...u, is_self: isSelf(req, u.user_id) })),
			roles: roles.data.map((r) => ({ id: r.id, name: r.name, is_admin: hasAdmin(r.perms), is_default: r.id === DEFAULT_ROLE_ID })),
		},
	});
});

router.get("/users/:id/connect-logs", requirePerm(PERM.USERS_READ), async (req, res) => {
	const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 1000);
	const result = await sql.getUserConnectLogs(req.params.id, limit);
	if (result.code !== 200) return res.status(500).json({ data: DB_ERROR });
	res.status(200).json({ data: result.data });
});

const roleChangeSchema = Joi.object({
	
	role_id: Joi.number().integer().positive().required(),
	code_2fa: Joi.string().pattern(/^\d{6}$/).required(),
});

router.put("/users/:id/role", requirePerm(PERM.ADMIN), async (req, res) => {
	const { error, value } = validate(roleChangeSchema, req.body);
	if (error) return res.status(400).json({ data: error });
	if (isSelf(req, req.params.id)) return res.status(403).json({ data: "Error : You can't change your own role." });
	if (!(await check2FA(req, value.code_2fa))) return res.status(401).json({ data: "2FA code not valid" });

	const state = await loadRolesAndUsers();
	if (!state) return res.status(500).json({ data: DB_ERROR });

	const target = state.users.find((u) => String(u.user_id) === String(req.params.id));
	if (!target) return res.status(404).json({ data: "Error : User not found" });
	const role = state.roles.find((r) => String(r.id) === String(value.role_id));
	if (!role) return res.status(404).json({ data: "Error : Role not found" });

	if (countAdminsAfter(state.roles, state.users, { userId: target.user_id, newRoleId: role.id }) === 0) {
		return res.status(409).json({ data: "Error : At least one account must keep access to the administration." });
	}

	const result = await sql.setUserRole(target.user_id, role.id);
	if (result.code !== 200) return res.status(500).json({ data: DB_ERROR });
	await audit(req, "user.role", "user", target.username, { from: target.role, to: role.name });
	res.status(200).json({ data: "Role updated successfully" });
});

const approvalSchema = Joi.object({ approved: Joi.boolean().required() });

router.put("/users/:id/approved", requirePerm(PERM.ADMIN), async (req, res) => {
	const { error, value } = validate(approvalSchema, req.body);
	if (error) return res.status(400).json({ data: error });
	if (isSelf(req, req.params.id)) return res.status(403).json({ data: "Error : You can't change your own approval." });

	const target = await sql.getUserById(req.params.id);
	if (target.code === 404) return res.status(404).json({ data: "Error : User not found" });
	if (target.code !== 200) return res.status(500).json({ data: DB_ERROR });

	const result = await sql.setUserApproved(target.data.user_id, value.approved);
	if (result.code !== 200) return res.status(500).json({ data: DB_ERROR });
	await audit(req, value.approved ? "user.approve" : "user.unapprove", "user", target.data.username);
	res.status(200).json({ data: "Approval updated successfully" });
});

const codeSchema = Joi.object({ code_2fa: Joi.string().pattern(/^\d{6}$/).required() });

router.put("/users/:id/reset-2fa", requirePerm(PERM.ADMIN), async (req, res) => {
	const { error, value } = validate(codeSchema, req.body);
	if (error) return res.status(400).json({ data: error });
	if (isSelf(req, req.params.id)) return res.status(403).json({ data: "Error : You can't reset your own 2FA here." });
	if (!(await check2FA(req, value.code_2fa))) return res.status(401).json({ data: "2FA code not valid" });

	const target = await sql.getUserById(req.params.id);
	if (target.code === 404) return res.status(404).json({ data: "Error : User not found" });
	if (target.code !== 200) return res.status(500).json({ data: DB_ERROR });

	const secret = new User({ email: target.data.email }).generateSecret2FA();
	const encrypted = encrypt(secret);
	if (!encrypted.ok) return res.status(500).json({ data: "Error: A problem occured in 2FA secret encryption process." });

	const result = await sql.resetUser2FA(target.data.user_id, encrypted.key);
	if (result.code !== 200) return res.status(500).json({ data: DB_ERROR });
	await audit(req, "user.reset_2fa", "user", target.data.username);
	res.status(200).json({ data: "2FA reset successfully. The user will see a new QR code at next login." });
});

router.get("/connect-logs", requirePerm(PERM.ADMIN), async (req, res) => {
	const days = Math.min(Math.max(parseInt(req.query.days, 10) || 30, 1), 365);
	const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 500, 1), 5000);
	const status = typeof req.query.status === "string" && /^[A-Z0-9_]{1,32}$/.test(req.query.status) ? req.query.status : null;
	const result = await sql.getConnectLogs({ days, status, limit });
	if (result.code !== 200) return res.status(500).json({ data: DB_ERROR });
	res.status(200).json({ data: result.data });
});

router.get("/roles", requirePerm(PERM.ADMIN), async (req, res) => {
	const [roles, perms] = await Promise.all([sql.getRolesWithPerms(), sql.getPerms()]);
	if (roles.code !== 200 || perms.code !== 200) return res.status(500).json({ data: DB_ERROR });
	const me = await sql.getUserById(req.session.user_id);
	res.status(200).json({
		data: {
			roles: roles.data.map((r) => ({
				...r,
				perms: r.perms.map(Number),
				is_own: me.code === 200 && String(me.data.role_id) === String(r.id),
				is_default: r.id === DEFAULT_ROLE_ID,
			})),
			permissions: mergeCatalogue(perms.data),
		},
	});
});

const roleSchema = Joi.object({
	name: Joi.string().trim().min(2).max(32).required(),
	perms: Joi.array().items(Joi.number().integer()).unique().max(64).required(),
	code_2fa: Joi.string().pattern(/^\d{6}$/).required(),
});

router.post("/roles", requirePerm(PERM.ADMIN), async (req, res) => {
	const { error, value } = validate(roleSchema, req.body);
	if (error) return res.status(400).json({ data: error });
	const known = await knownPermIds();
	if (!known) return res.status(500).json({ data: DB_ERROR });
	if (!value.perms.every((id) => known.has(id))) return res.status(400).json({ data: "Error : Unknown permission." });
	if (!(await check2FA(req, value.code_2fa))) return res.status(401).json({ data: "2FA code not valid" });

	const roles = await sql.getRolesWithPerms();
	if (roles.code !== 200) return res.status(500).json({ data: DB_ERROR });
	if (roles.data.some((r) => r.name.toLowerCase() === value.name.toLowerCase())) {
		return res.status(403).json({ data: "Error : A role with this name already exists." });
	}

	const result = await sql.createRole(value.name, value.perms);
	if (result.code !== 200) return res.status(500).json({ data: DB_ERROR });
	await audit(req, "role.create", "role", value.name, { perms: value.perms });
	res.status(201).json({ data: { id: result.data.id } });
});

router.put("/roles/:id", requirePerm(PERM.ADMIN), async (req, res) => {
	const { error, value } = validate(roleSchema, req.body);
	if (error) return res.status(400).json({ data: error });
	const known = await knownPermIds();
	if (!known) return res.status(500).json({ data: DB_ERROR });
	if (!value.perms.every((id) => known.has(id))) return res.status(400).json({ data: "Error : Unknown permission." });
	if (!(await check2FA(req, value.code_2fa))) return res.status(401).json({ data: "2FA code not valid" });

	const state = await loadRolesAndUsers();
	if (!state) return res.status(500).json({ data: DB_ERROR });
	const role = state.roles.find((r) => String(r.id) === String(req.params.id));
	if (!role) return res.status(404).json({ data: "Error : Role not found" });
	if (state.roles.some((r) => r !== role && r.name.toLowerCase() === value.name.toLowerCase())) {
		return res.status(403).json({ data: "Error : A role with this name already exists." });
	}

	const perms = [...new Set(value.perms)];

	const me = state.users.find((u) => isSelf(req, u.user_id));
	if (me && String(me.role_id) === String(role.id) && !hasAdmin(perms)) {
		return res.status(409).json({ data: "Error : You can't remove the administration access from your own role." });
	}
	if (countAdminsAfter(state.roles, state.users, { roleId: role.id, newPerms: perms }) === 0) {
		return res.status(409).json({ data: "Error : At least one account must keep access to the administration." });
	}

	const result = await sql.updateRole(role.id, value.name, perms);
	if (result.code !== 200) return res.status(500).json({ data: DB_ERROR });
	await audit(req, "role.modify", "role", value.name, {
		previous_name: role.name !== value.name ? role.name : undefined,
		added: perms.filter((p) => !role.perms.map(Number).includes(p)),
		removed: role.perms.map(Number).filter((p) => !perms.includes(p)),
	});
	res.status(200).json({ data: "Role updated successfully" });
});

router.delete("/roles/:id", requirePerm(PERM.ADMIN), async (req, res) => {
	const { error, value } = validate(codeSchema, req.body ?? {});
	if (error) return res.status(400).json({ data: error });
	if (!(await check2FA(req, value.code_2fa))) return res.status(401).json({ data: "2FA code not valid" });

	const roles = await sql.getRolesWithPerms();
	if (roles.code !== 200) return res.status(500).json({ data: DB_ERROR });
	const role = roles.data.find((r) => String(r.id) === String(req.params.id));
	if (!role) return res.status(404).json({ data: "Error : Role not found" });
	if (role.id === DEFAULT_ROLE_ID) {
		return res.status(409).json({ data: "Error : The default role of new accounts can't be deleted." });
	}
	if (role.users_count > 0) {
		return res.status(409).json({ data: "Error : This role is still assigned. Move its accounts to another role first." });
	}

	const result = await sql.deleteRole(role.id);
	if (result.code !== 200) return res.status(500).json({ data: DB_ERROR });
	await audit(req, "role.delete", "role", role.name);
	res.status(200).json({ data: "Role deleted successfully" });
});

router.get("/audit", requirePerm(PERM.ADMIN), async (req, res) => {
	const days = Math.min(Math.max(parseInt(req.query.days, 10) || 90, 1), 3650);
	const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 500, 1), 5000);
	const action = typeof req.query.action === "string" && /^[a-z_.]{1,48}$/.test(req.query.action) ? req.query.action : null;
	const result = await sql.getAudit({ days, action, limit });
	if (result.code !== 200) return res.status(500).json({ data: DB_ERROR });
	res.status(200).json({ data: result.data });
});

module.exports = router;
