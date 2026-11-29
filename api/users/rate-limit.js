function rateLimit({ windowMs, max, message = "Too many attempts. Please try again later." }) {
	const hits = new Map();
	setInterval(() => {
		const limit = Date.now() - windowMs;
		for (const [key, times] of hits) {
			const recent = times.filter((t) => t > limit);
			if (recent.length === 0) hits.delete(key);
			else hits.set(key, recent);
		}
	}, windowMs).unref();

	return (req, res, next) => {
		const ip = req.headers["x-forwarded-for"] || req.ip || "unknown";
		const key = `${ip}|${req.baseUrl}${req.path}`;
		const now = Date.now();
		const recent = (hits.get(key) || []).filter((t) => t > now - windowMs);
		recent.push(now);
		hits.set(key, recent);

		if (recent.length > max) {
			res.set("Retry-After", String(Math.ceil(windowMs / 1000)));
			return res.status(429).json({ data: message });
		}
		next();
	};
}

module.exports = { rateLimit };
