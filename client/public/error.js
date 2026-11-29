const path = window.location.pathname + window.location.search;

const pathEl = document.getElementById("error-path");
if (pathEl) pathEl.textContent = path;

const login = document.getElementById("error-login");
if (login && !path.startsWith("/connect")) {
	login.href = `/connect?next=${encodeURIComponent(path)}`;
}
