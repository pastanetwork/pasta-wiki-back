# PASTANETWORK WIKI MANAGER - PUBLIC API

---

## Articles

### [/api/v1/articles/all]() - GET :

- 200 : 
```json
{"data":[
    {
    "title":"Configurer son serveur",
    "title_urlized":"configurer_son_serveur",
    "category":"Tutoriels","category_urlized":"tutoriels",
    "lang":"fr_fr","content":"",
    "enabled":true // shown only if user has permission, else article will not be send.
    },{...}
]};
```

### [/api/v1/articles/:lang]() - GET :

Take a lang code in parameter (en_us, fr_fr, de_de, es_es,.. ).

- 200 :

```json
{"data":[
    {
    "title":"Configurer son serveur",
    "title_urlized":"configurer_son_serveur",
    "category":"Tutoriels","category_urlized":"tutoriels",
    "lang":"fr_fr","content":"",
    "enabled":true // shown only if user has permission, else article will not be send.
    },{...}
]};
```
- 404 : 

```json
{"data":"Error : No article found with [lang_code] as language"}
```

---

## Categories

### [/api/v1/categories/all]() - GET :

- 200 : 
```json
{"data":[
    {
    "title":"Tutoriels",
    "title_urlized":"tutoriels",
    "lang":"fr_fr","articles_nb":"1",
    "enabled":true // shown only if user has permission, else article will not be send.
    },{...}
]}
```

### [/api/v1/categories/lang/:lang]() - GET :

Take a lang code in parameter (en_us, fr_fr, de_de, es_es,.. ).

- 200 :

```json
{"data":[
    {
    "title":"Tutoriels",
    "title_urlized":"tutoriels",
    "lang":"fr_fr",
    "articles_nb":"1",
    "enabled":true // shown only if user has permission, else article will not be send.
    },{...}
]}
```
- 404 : 

```json
{"data":"Error : No category found with [lang_code] as language"}
```

### [/api/v1/categories/get-langs]() - GET :

- 200 :

```json
{"data":[
    {
    "lang":{
        "name":"English (US)",
        "code":"en_us"
    }
    },{...}
]}
```
---

## Administration

All routes below are mounted on `/api/v1/users/admin` and answer `{"data": ...}`.
Every permission check (`verifPerm`) requires a 2FA-verified session (`verified_2fa: true` in the token).
Permissions: `11` (users.read) for reading accounts, `10` (admin.access) for everything else.
Routes marked **2FA** require the administrator's current 2FA code in `code_2fa`.

### Accounts

| Method | Route | Body | Notes |
| --- | --- | --- | --- |
| GET | `/users` | | `{ can_manage, users: [{ user_id, username, email, created_at, role_id, role, definitive, approved, last_login, failed_30d, is_self }], roles: [{ id, name, is_admin }] }` |
| GET | `/users/:id/connect-logs?limit=100` | | Connection history of one account (max 1000) |
| PUT | `/users/:id/role` | `{ role_id, code_2fa }` | **2FA**. `role_id` required (column is NOT NULL). Not on yourself. Refused (409) if no account would keep admin access |
| PUT | `/users/:id/approved` | `{ approved }` | Not on yourself |
| PUT | `/users/:id/reset-2fa` | `{ code_2fa }` | **2FA**. New secret, `definitive = false`: the QR code is shown again at next login |

### Roles

| Method | Route | Body | Notes |
| --- | --- | --- | --- |
| GET | `/roles` | | `{ roles: [{ id, name, perms, users_count, is_own, is_default }], permissions: [{ id, code, group }] }` (permissions read from `perms.perms`) |
| POST | `/roles` | `{ name, perms, code_2fa }` | **2FA**. 201 `{ id }`. Unique name (case-insensitive) |
| PUT | `/roles/:id` | `{ name, perms, code_2fa }` | **2FA**. `perms` must exist in `perms.perms`. You can't remove admin access from your own role |
| DELETE | `/roles/:id` | `{ code_2fa }` | **2FA**. 409 while accounts still have this role, and always for role 1 (default role of new accounts) |

The permission catalogue lives in `users/permissions.js`.

### Logs

| Method | Route | Notes |
| --- | --- | --- |
| GET | `/connect-logs?days=30&status=FAILED&limit=500` | All accounts. `status`: `SUCCESS`, `FAILED`, `FAILED_2FA`, `NOT_APPROVED` |
| GET | `/audit?days=90&action=role.&limit=500` | Audit log. `action` is a prefix (`article.`, `category.`, `user.`, `role.`) |

Audit actions: `article.create|move|publish|hide|delete`, `category.create|move|publish|hide|delete`,
`user.role|approve|unapprove|reset_2fa|modify_self`, `role.create|modify|delete`.
`publish` / `hide` are recorded when the client sends `prev_enabled` with `/articles/modify` or `/categories/modify`.

### Rate limiting

`/users/login` and `/users/register`: 10 attempts per 15 minutes per IP.
`/users/verify-code-2fa` and `/users/modify`: 10 attempts per 5 minutes per IP. Over the limit: `429`.

### Account approval

Set `WIKI_REQUIRE_APPROVAL=true` to refuse logins from accounts not approved by an administrator (`403`, logged as `NOT_APPROVED`).
