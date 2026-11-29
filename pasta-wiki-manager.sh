#!/bin/bash

set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
umask 077

IMAGE="pasta-wiki-manager"
REPO_ZIP="${PWM_REPO_ZIP:-https://github.com/pastanetwork/pasta-wiki-back/archive/refs/heads/main.zip}"
PG_CLIENT_IMAGE="postgres:17-alpine"
DB_DEFAULT="pasta-wiki-manager"
BACKUP_DIR="backups"
BACKUPS_KEPT=10
DOCKER_SUBNET="172.16.0.0/12"
CONFIG_TMP="/root/.pwm_install.tmp"
UPDATE_TMP=""

die() { echo "Error: $*" >&2; exit 1; }
info() { echo "==> $*"; }

env_get() {
	[ -f .env ] || return 1
	grep -E "^$1=" .env | tail -n 1 | cut -d= -f2- | sed -E "s/^'(.*)'\$/\\1/; s/^\"(.*)\"\$/\\1/"
}

require_root() {
	[ "$(id -u)" -eq 0 ] || die "this command must be run as root (sudo $0 $*)."
}

pg_run() {
	local tool="$1"; shift
	[ -f .env ] || die ".env not found. Run: $0 config env"
	PGPASSWORD="$(env_get POSTGRES_PASSWORD)" docker run --rm -i \
		--add-host=host.docker.internal:host-gateway \
		-e PGPASSWORD \
		"$PG_CLIENT_IMAGE" "$tool" \
		-h "$(env_get POSTGRES_HOST)" -p "$(env_get POSTGRES_PORT)" \
		-U "$(env_get POSTGRES_USER)" "$@"
}

psql_app() {
	pg_run psql -d "$(env_get POSTGRES_DATABASE)" -v ON_ERROR_STOP=1 -q "$@"
}

config_env() {
	local pg_local=false pg_host="host.docker.internal" pg_user="$DB_DEFAULT" pg_password=""
	if [ -f "$CONFIG_TMP" ]; then
		source "$CONFIG_TMP"
	fi

	local jwt_secret encrypt_2fa
	jwt_secret="$(env_get JWT_SECRET 2>/dev/null || true)"
	encrypt_2fa="$(env_get ENCRYPT_2FA 2>/dev/null || true)"
	if [ -n "$encrypt_2fa" ]; then
		info "Existing JWT and 2FA keys kept."
		cp .env ".env.bak.$(date +%Y%m%d%H%M%S)"
	fi
	jwt_secret="${jwt_secret:-$(openssl rand -base64 32)}"
	encrypt_2fa="${encrypt_2fa:-$(openssl rand -base64 32)}"

	local express_port express_route frontend_url
	read -rp "Express port (default 3001): " express_port
	read -rp "Express public route (default api/v1): " express_route
	read -rp "Frontend url (default localhost:3000): " frontend_url

	local db_host db_port db_user db_password db_name
	if [ "$pg_local" = true ]; then
		echo "Using local PostgreSQL configuration..."
		db_host="$pg_host"; db_port=5432; db_user="$pg_user"; db_password="$pg_password"; db_name="$DB_DEFAULT"
	else
		read -rp "Postgres server address (default host.docker.internal = this machine): " db_host
		read -rp "Postgres port (default 5432): " db_port
		read -rp "Postgres user (default $DB_DEFAULT): " db_user
		read -rsp "Postgres password: " db_password; echo
		read -rp "Postgres database name (default $DB_DEFAULT): " db_name
	fi

	express_port="${express_port:-3001}"
	express_route="${express_route:-api/v1}"
	frontend_url="${frontend_url:-localhost:3000}"
	db_host="${db_host:-host.docker.internal}"
	db_port="${db_port:-5432}"
	db_user="${db_user:-$DB_DEFAULT}"
	db_name="${db_name:-$DB_DEFAULT}"

	local value
	for value in "$express_route" "$frontend_url" "$db_host" "$db_user" "$db_password" "$db_name"; do
		case "$value" in
			*"'"* | *$'\n'*) die "values can't contain a single quote or a line break." ;;
		esac
	done
	[[ "$express_port" =~ ^[0-9]+$ && "$db_port" =~ ^[0-9]+$ ]] || die "ports must be numbers."

	cat > .env <<EOF
#EXPRESS values
EXPRESS_PORT=$express_port
EXPRESS_PUBLIC_ROUTE='$express_route'

#FRONTEND
FRONTEND_URL='$frontend_url'

#POSTGRES VALUES
POSTGRES_USER='$db_user'
POSTGRES_PASSWORD='$db_password'
POSTGRES_HOST='$db_host'
POSTGRES_PORT=$db_port
POSTGRES_DATABASE='$db_name'

#JWT SECRET KEY
JWT_SECRET='$jwt_secret'

# 2FA ENCRYPTION KEY : never change it on an existing install
ENCRYPT_2FA='$encrypt_2fa'
EOF
	chmod 600 .env
	rm -f "$CONFIG_TMP"
	info "Configuration saved in .env"
}

config_reset() {
	if [ -f .env ]; then
		echo "This deletes .env, including ENCRYPT_2FA: existing accounts won't be able to use their 2FA anymore."
		local answer
		read -rp "Type RESET to confirm: " answer
		[ "$answer" = "RESET" ] || die "cancelled."
		cp .env ".env.bak.$(date +%Y%m%d%H%M%S)"
	fi
	rm -f .env "$CONFIG_TMP"
	info "Config reset (previous .env kept as .env.bak.*)"
}

ensure_migrations_table() {
	psql_app -c "SET client_min_messages = warning; CREATE TABLE IF NOT EXISTS public.pwm_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW());"
}

migrate() {
	ensure_migrations_table
	local applied file name pending=0
	applied="$(psql_app -tA -c "SELECT name FROM public.pwm_migrations;")"
	shopt -s nullglob
	for file in migrations/*.sql; do
		name="$(basename "$file")"
		grep -qxF "$name" <<< "$applied" && continue
		info "Applying migration $name"
		if ! { cat "$file"; printf "\nINSERT INTO public.pwm_migrations (name) VALUES ('%s');\n" "$name"; } | psql_app -1 -f -; then
			die "migration $name failed and was rolled back. The running application was not changed."
		fi
		pending=$((pending + 1))
	done
	shopt -u nullglob
	[ "$pending" -gt 0 ] || info "Database already up to date."
}

mark_migrations_applied() {
	ensure_migrations_table
	local file
	shopt -s nullglob
	for file in migrations/*.sql; do
		psql_app -c "INSERT INTO public.pwm_migrations (name) VALUES ('$(basename "$file")') ON CONFLICT DO NOTHING;"
	done
	shopt -u nullglob
}

db_init() {
	[ -f postgres-init.sql ] || die "postgres-init.sql not found."
	info "Creating tables"
	psql_app -f - < postgres-init.sql
	mark_migrations_applied
}

backup() {
	mkdir -p "$BACKUP_DIR"
	local file
	file="$(mktemp "$BACKUP_DIR/$(env_get POSTGRES_DATABASE)_$(date +%Y-%m-%d_%H-%M-%S)_XXXX.dump")"
	info "Backing up the database to $file"
	if ! pg_run pg_dump -Fc "$(env_get POSTGRES_DATABASE)" > "$file"; then
		rm -f "$file"
		die "backup failed (see the error above), nothing was changed."
	fi
	ls -1t "$BACKUP_DIR"/*.dump 2>/dev/null | tail -n +$((BACKUPS_KEPT + 1)) | xargs -r rm -f --
}

restore() {
	local file="${1:-}"
	[ -f "$file" ] || die "usage: $0 restore $BACKUP_DIR/<file>.dump"
	echo "This replaces the current data with $file. The application is stopped during the restore."
	local answer
	read -rp "Type RESTORE to confirm: " answer
	[ "$answer" = "RESTORE" ] || die "cancelled."
	backup
	docker compose stop
	if ! pg_run pg_restore --clean --if-exists --no-owner -d "$(env_get POSTGRES_DATABASE)" < "$file"; then
		docker compose up -d
		die "restore failed. The safety backup taken just before is the most recent file in $BACKUP_DIR."
	fi
	docker compose up -d
	info "Restored from $file"
}

install_docker() {
	if command -v docker > /dev/null && docker compose version > /dev/null 2>&1; then
		info "Docker already installed."
		return
	fi
	info "Installing Docker"
	apt-get update
	apt-get install -y ca-certificates curl
	install -m 0755 -d /etc/apt/keyrings
	curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
	chmod a+r /etc/apt/keyrings/docker.asc
	echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
		> /etc/apt/sources.list.d/docker.list
	apt-get update
	apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
}

install_postgres() {
	info "Installing PostgreSQL"
	apt-get install -y postgresql

	local conf_dir
	conf_dir="$(dirname "$(find /etc/postgresql -name postgresql.conf -type f | head -n 1)")"
	[ -f "$conf_dir/pg_hba.conf" ] || die "PostgreSQL config directory not found."

	sed -i -E "s/^#?listen_addresses\s*=.*/listen_addresses = '*'/" "$conf_dir/postgresql.conf"
	if ! grep -q "pasta-wiki-manager docker" "$conf_dir/pg_hba.conf"; then
		printf "\n# pasta-wiki-manager docker containers\nhost    all    all    %s    scram-sha-256\n" "$DOCKER_SUBNET" >> "$conf_dir/pg_hba.conf"
	fi
	systemctl restart postgresql

	local user password
	read -rp "Postgres username (default $DB_DEFAULT): " user
	user="${user:-$DB_DEFAULT}"
	[[ "$user" =~ ^[A-Za-z0-9_-]+$ ]] || die "username: letters, digits, - and _ only."
	read -rsp "Password for $user (leave empty to generate one): " password; echo
	if [ -z "$password" ]; then
		password="$(openssl rand -base64 24 | tr -d '/+=')"
		info "Password generated (stored in .env)."
	fi
	case "$password" in *"'"* | *$'\n'*) die "the password can't contain a single quote or a line break." ;; esac

	if [ -z "$(runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_roles WHERE rolname = '$user'")" ]; then
		runuser -u postgres -- psql -v ON_ERROR_STOP=1 -q <<< "CREATE ROLE \"$user\" LOGIN PASSWORD '$password';"
	else
		runuser -u postgres -- psql -v ON_ERROR_STOP=1 -q <<< "ALTER ROLE \"$user\" PASSWORD '$password';"
	fi
	if [ -z "$(runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_database WHERE datname = '$DB_DEFAULT'")" ]; then
		runuser -u postgres -- createdb -O "$user" -E UTF8 --locale=C.UTF-8 -T template0 "$DB_DEFAULT"
	else
		info "Database $DB_DEFAULT already exists: kept as is."
	fi

	cat > "$CONFIG_TMP" <<EOF
pg_local=true
pg_host='host.docker.internal'
pg_user='$user'
pg_password='$password'
EOF
}

install() {
	require_root install
	[ ! -f .env ] || die ".env already exists: this machine is already installed. Use '$0 update'."
	apt-get update
	apt-get install -y ca-certificates curl unzip openssl
	install_docker

	local answer
	read -rp "Install PostgreSQL on this machine? (y/N): " answer
	if [[ "${answer:-N}" =~ ^[yY]$ ]]; then
		install_postgres
	fi

	info "Environment configuration"
	config_env

	info "Building the application"
	docker build -t "$IMAGE" .

	read -rp "Create the tables now with postgres-init.sql? (Y/n): " answer
	if [[ "${answer:-Y}" =~ ^[yY]$ ]]; then
		db_init
	fi

	docker compose up -d
	info "Installed. Logs: $0 logs"
}

update() {
	[ -f .env ] || die ".env not found: install first."

	backup

	local src
	UPDATE_TMP="$(mktemp -d)"
	trap 'rm -rf "$UPDATE_TMP"' EXIT
	info "Downloading the latest version"
	curl -fsSL -o "$UPDATE_TMP/app.zip" "$REPO_ZIP"
	unzip -q "$UPDATE_TMP/app.zip" -d "$UPDATE_TMP/src"
	src="$(find "$UPDATE_TMP/src" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
	[ -f "$src/package.json" ] || die "unexpected archive content, nothing was changed."

	find . -mindepth 1 -maxdepth 1 ! -name .env ! -name '.env.bak.*' ! -name "$BACKUP_DIR" -exec rm -rf {} +
	cp -a "$src"/. .
	chmod +x pasta-wiki-manager.sh

	info "Building the new image"
	docker build -t "$IMAGE" .

	migrate
	docker compose up -d
	docker image prune -f --filter "label=app=pasta-wiki-manager" > /dev/null
	info "Updated successfully. Backup: $(ls -1t "$BACKUP_DIR"/*.dump | head -n 1)"
}

main() {
	case "${1:-}" in
		install) install ;;
		update) update ;;
		start) docker compose up -d ;;
		stop) docker compose down ;;
		restart) docker compose restart ;;
		status) docker compose ps ;;
		logs) docker compose logs -f --tail=100 ;;
		migrate) migrate ;;
		backup) backup ;;
		restore) restore "${2:-}" ;;
		config)
			case "${2:-}" in
				env) config_env ;;
				reset) config_reset ;;
				*) echo "Usage: $0 config {env|reset}"; exit 1 ;;
			esac
			;;
		*)
			echo "Usage: $0 {install|update|start|stop|restart|status|logs|config|migrate|backup|restore}"
			exit 1
			;;
	esac
}

main "$@"
exit $?
