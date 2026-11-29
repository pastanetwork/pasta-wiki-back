import { t, updateLang } from "/public/global.js";
import { ACCOUNT_RULES, isPasswordValid, passwordChecklistHtml, updatePasswordChecklist } from "/public/ui.js";

const el = {
	panel: document.getElementById("connect-panel"),
	form: document.getElementById("connect-form"),
	title: document.getElementById("connect-title"),
	subtitle: document.getElementById("connect-subtitle"),
	usernameGroup: document.getElementById("username-group"),
	username: document.getElementById("username"),
	email: document.getElementById("email"),
	password: document.getElementById("password"),
	confirmGroup: document.getElementById("password-confirm-group"),
	confirm: document.getElementById("password-confirm"),
	capsLock: document.getElementById("caps-lock-hint"),
	log: document.getElementById("connect-log"),
	send: document.getElementById("connect-send"),
	sendLabel: document.getElementById("connect-send-label"),
	switchLabel: document.getElementById("switch-login-register-label"),
	switchBtn: document.getElementById("switch-login-register"),

	tfaPanel: document.getElementById("two-factor-auth-form"),
	tfaForm: document.getElementById("two-factor-form"),
	tfaCode: document.getElementById("two-factor-input-code"),
	tfaSend: document.getElementById("two-factor-send-code"),
	tfaLog: document.getElementById("two-factor-auth-log"),
	tfaQr: document.getElementById("two-factor-qrcode-holder"),
	tfaBack: document.getElementById("two-factor-back"),
};

// Exigences du mot de passe, affichées à l'inscription (mêmes règles que le serveur).
const rulesSlot = document.getElementById("password-rules-slot");
rulesSlot.innerHTML = passwordChecklistHtml("password-rules");
const rulesList = document.getElementById("password-rules");
el.password.addEventListener("input", () => updatePasswordChecklist(rulesList, el.password.value));

const eyeIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="currentColor" aria-hidden="true" viewBox="0 0 16 16"><path d="M16 8s-3-5.5-8-5.5S0 8 0 8s3 5.5 8 5.5S16 8 16 8M1.173 8a13 13 0 0 1 1.66-2.043C4.12 4.668 5.88 3.5 8 3.5s3.879 1.168 5.168 2.457A13 13 0 0 1 14.828 8q-.086.13-.195.288c-.335.48-.83 1.12-1.465 1.755C11.879 11.332 10.119 12.5 8 12.5s-3.879-1.168-5.168-2.457A13 13 0 0 1 1.172 8z"/><path d="M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M4.5 8a3.5 3.5 0 1 1 7 0 3.5 3.5 0 0 1-7 0"/></svg>`;

const params = new URLSearchParams(window.location.search);
let step = params.get("require2fa") === "true" ? "2fa" : "login";

// Page à rejoindre après connexion : seulement un chemin interne au site.
const next = params.get("next");
const redirectTarget = next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";

/* ── Messages ── */

function showMessage(target, text, type = "error") {
	target.textContent = text;
	target.dataset.type = type;
	target.hidden = !text;
}

function setFieldError(input, key, fallback) {
	const hint = document.getElementById(`${input.id}-error`);
	const message = key ? t(key, fallback) : "";
	hint.textContent = message;
	input.setAttribute("aria-invalid", message ? "true" : "false");
	return !message;
}

function setBusy(button, busy) {
	button.disabled = busy;
	button.setAttribute("aria-busy", String(busy));
}

// Lit la réponse JSON sans planter si le serveur renvoie autre chose.
async function postJson(url, body) {
	try {
		const response = await fetch(url, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		});
		let payload = null;
		try {
			payload = await response.json();
		} catch {
			/* réponse vide ou non JSON */
		}
		const message = typeof payload?.data === "string" ? payload.data : "";
		return { ok: response.ok, status: response.status, message };
	} catch (error) {
		console.error(`Erreur réseau ${url} :`, error);
		return { ok: false, status: 0, message: t("connect.error.network", "Unable to reach the server. Check your connection.") };
	}
}

/* ── Étapes ── */

function updateStep({ focus = true } = {}) {
	const register = step === "register";
	el.panel.hidden = step === "2fa";
	el.tfaPanel.hidden = step !== "2fa";

	if (step === "2fa") {
		document.title = `${t("connect.2fa", "2FA Verification")} - Pastanetwork Wiki Manager`;
		loadQRCode();
		if (focus) el.tfaCode.focus();
		updateLang();
		return;
	}

	const titleKey = register ? "connect.register" : "connect.login";
	el.title.dataset.traduction = titleKey;
	el.title.textContent = t(titleKey, register ? "Register" : "Login");
	el.sendLabel.dataset.traduction = titleKey;
	el.sendLabel.textContent = el.title.textContent;
	el.subtitle.dataset.traduction = register ? "connect.register.subtitle" : "connect.login.subtitle";
	el.switchLabel.dataset.traduction = register ? "connect.switch-to-connect" : "connect.switch-to-register";
	el.switchBtn.dataset.traduction = register ? "connect.switch-to-connect.link" : "connect.switch-to-register.link";
	document.title = `${el.title.textContent} - Pastanetwork Wiki Manager`;

	el.usernameGroup.hidden = !register;
	el.confirmGroup.hidden = !register;
	rulesSlot.hidden = !register;
	updatePasswordChecklist(rulesList, el.password.value);
	el.password.autocomplete = register ? "new-password" : "current-password";

	for (const input of [el.username, el.email, el.password, el.confirm]) setFieldError(input, null);
	showMessage(el.log, "");
	updateLang();

	if (focus) (register ? el.username : el.email).focus();
}

el.switchBtn.addEventListener("click", () => {
	step = step === "login" ? "register" : "login";
	el.password.value = "";
	el.confirm.value = "";
	updateStep();
});

el.tfaBack.addEventListener("click", () => {
	step = "login";
	el.tfaCode.value = "";
	showMessage(el.tfaLog, "");
	history.replaceState(null, "", window.location.pathname);
	updateStep();
});

/* ── Vérification des champs ── */

function validate() {
	const register = step === "register";
	let valid = true;

	if (register) {
		const username = el.username.value.trim();
		valid = setFieldError(el.username, ACCOUNT_RULES.username.test(username) ? null : "connect.error.username", "5 to 32 letters or digits.") && valid;
	}

	const email = el.email.value.trim();
	const emailKey =
		email === "" ? "connect.error.email_required"
		: !el.email.validity.valid ? "connect.error.email"
		: register && email.length > ACCOUNT_RULES.emailMax ? "account.email.too_long"
		: null;
	const emailFallback = { "connect.error.email_required": "Enter your email address.", "connect.error.email": "This email address is not valid.", "account.email.too_long": "32 characters maximum." }[emailKey];
	valid = setFieldError(el.email, emailKey, emailFallback) && valid;

	const passwordKey =
		el.password.value === "" ? "connect.error.password"
		: register && !isPasswordValid(el.password.value) ? "connect.error.password_rules"
		: null;
	valid = setFieldError(el.password, passwordKey, passwordKey === "connect.error.password" ? "Enter your password." : "The password doesn't meet the requirements below.") && valid;

	if (register) {
		const mismatch = el.confirm.value !== el.password.value;
		valid = setFieldError(el.confirm, mismatch ? "connect.error.mismatch" : null, "The passwords don't match.") && valid;
	}

	if (!valid) el.form.querySelector('[aria-invalid="true"]')?.focus();
	return valid;
}

// Une erreur disparaît dès que le champ est corrigé.
for (const input of [el.username, el.email, el.password, el.confirm]) {
	input.addEventListener("input", () => {
		if (input.getAttribute("aria-invalid") === "true") setFieldError(input, null);
	});
}

el.confirm.addEventListener("blur", () => {
	if (step === "register" && el.confirm.value && el.confirm.value !== el.password.value) {
		setFieldError(el.confirm, "connect.error.mismatch", "The passwords don't match.");
	}
});

/* ── Envoi ── */

el.form.addEventListener("submit", async (event) => {
	event.preventDefault();
	showMessage(el.log, "");
	if (!validate()) return;

	const register = step === "register";
	const body = register
		? { email: el.email.value.trim(), password: el.password.value, username: el.username.value.trim() }
		: { email: el.email.value.trim(), password: el.password.value };

	setBusy(el.send, true);
	const result = await postJson(register ? "/api/v1/users/register" : "/api/v1/users/login", body);
	setBusy(el.send, false);

	el.password.value = "";
	el.confirm.value = "";

	if (result.ok) {
		step = "2fa";
		updateStep();
		if (result.message) showMessage(el.tfaLog, result.message, "success");
		return;
	}
	showMessage(el.log, result.message || t("connect.error.generic", "Something went wrong. Please try again."));
	el.password.focus();
});

/* ── Mot de passe : affichage et verrouillage majuscules ── */

for (const toggle of document.querySelectorAll(".password-toggle")) {
	toggle.innerHTML = eyeIcon;
	toggle.addEventListener("click", () => {
		const input = document.getElementById(toggle.dataset.toggle);
		const visible = input.type === "password";
		input.type = visible ? "text" : "password";
		toggle.setAttribute("aria-pressed", String(visible));
		const key = visible ? "connect.password.hide" : "connect.password.show";
		toggle.dataset.traductionAriaLabel = key;
		toggle.setAttribute("aria-label", t(key, visible ? "Hide password" : "Show password"));
	});
}

for (const input of [el.password, el.confirm]) {
	for (const type of ["keydown", "keyup"]) {
		input.addEventListener(type, (event) => {
			if (typeof event.getModifierState === "function") el.capsLock.hidden = !event.getModifierState("CapsLock");
		});
	}
	input.addEventListener("blur", () => (el.capsLock.hidden = true));
}

/* ── Double authentification ── */

function loadQRCode() {
	el.tfaQr.hidden = true;
	el.tfaQr.querySelector("img")?.remove();

	const img = new Image();
	img.alt = t("connect.2fa.qr_alt", "QR code for 2FA setup");
	img.dataset.traductionAlt = "connect.2fa.qr_alt";
	img.width = 180;
	img.height = 180;
	// Le code QR n'existe que tant que la double authentification n'est pas configurée.
	img.onload = () => {
		el.tfaQr.prepend(img);
		el.tfaQr.hidden = false;
	};
	img.src = `/api/v1/users/qrcode-2fa?t=${Date.now()}`;
}

// Chiffres seulement, espaces et tirets ignorés (collage depuis une application).
el.tfaCode.addEventListener("input", () => {
	const digits = el.tfaCode.value.replace(/\D/g, "").slice(0, 6);
	el.tfaCode.value = digits.length > 3 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits;
	if (el.tfaCode.getAttribute("aria-invalid") === "true") {
		el.tfaCode.setAttribute("aria-invalid", "false");
		showMessage(el.tfaLog, "");
	}
	if (digits.length === 6 && !el.tfaSend.disabled) el.tfaForm.requestSubmit();
});

el.tfaForm.addEventListener("submit", async (event) => {
	event.preventDefault();
	const code = el.tfaCode.value.replace(/\D/g, "");

	if (!/^\d{6}$/.test(code)) {
		el.tfaCode.setAttribute("aria-invalid", "true");
		showMessage(el.tfaLog, t("connect.error.code", "The code must have 6 digits."));
		el.tfaCode.focus();
		return;
	}

	setBusy(el.tfaSend, true);
	const result = await postJson("/api/v1/users/verify-code-2fa", { code });

	if (result.ok) {
		showMessage(el.tfaLog, result.message || t("connect.2fa.success", "Verified. Redirecting…"), "success");
		window.location.replace(redirectTarget);
		return;
	}

	setBusy(el.tfaSend, false);
	el.tfaCode.value = "";
	el.tfaCode.setAttribute("aria-invalid", "true");
	showMessage(el.tfaLog, result.message || t("connect.error.code_rejected", "This code was rejected. Wait for the next one and try again."));
	el.tfaCode.focus();
});

/* ── Démarrage ── */

updateStep();
