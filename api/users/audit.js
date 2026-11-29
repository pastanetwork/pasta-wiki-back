const { checkJWT } = require("../../express_utils/utils");
const { insertAudit } = require("./admin_sql_requests");

/**
 * @param {import("express").Request} req
 * @param {string} action       ex. "article.create", "user.role"
 * @param {string} target_type  ex. "article", "category", "user", "role"
 * @param {string} target       libellé lisible de la cible
 * @param {object} [details]    avant / après, etc.
 */
async function audit(req, action, target_type, target, details = null) {
	try {
		const session = checkJWT(req.cookies?.authToken);
		const result = await insertAudit({
			actor_id: session.ok ? session.user.user_id : null,
			actor_name: session.ok ? session.user.email : null,
			action,
			target_type,
			target: String(target ?? "").slice(0, 255),
			details,
			ip: req.headers["x-forwarded-for"] || req.ip || null,
		});
		if (result.code !== 200) console.error("Journal d'audit : écriture impossible", result.data);
	} catch (error) {
		console.error("Journal d'audit :", error);
	}
}

module.exports = { audit };
