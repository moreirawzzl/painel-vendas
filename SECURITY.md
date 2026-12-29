# KZ CHEATS — Security baseline

## Scope

This document describes controls currently present in the Node.js store. It is not an OWASP ASVS certification or an independent penetration-test report.

## Administrator and team access

- Passwords are verified with Argon2id. Existing legacy administrator passwords are migrated when the server starts.
- Every administrator must enroll in TOTP before receiving an authenticated panel session.
- TOTP secrets are encrypted with AES-256-GCM using `KZ_AUTH_ENCRYPTION_KEY`.
- Ten one-use recovery codes are generated when TOTP is first enrolled. Only their SHA-256 digests are stored.
- TOTP time steps cannot be reused after successful authentication.
- Login uses a short-lived, hashed challenge bound to the initiating IP address and user-agent.
- Failed login and verification attempts are rate-limited and persisted in the local database file.
- Admin session tokens are random, stored only as SHA-256 digests, expire after eight hours, and can be revoked individually or across all devices.
- Production session cookies use `__Host-`, `HttpOnly`, `Secure`, `SameSite=Strict`, and `Path=/`.
- Changing an administrator password requires the current password and a fresh, unused second-factor code; all active sessions are then revoked.
- Mutating API requests validate the `Origin` host when the header is present and reject cross-site Fetch Metadata when Origin is absent.
- API responses are marked `no-store`; security headers include `nosniff`, frame denial, Referrer-Policy, Permissions-Policy, COOP, and HSTS in production.

## Customer accounts

- New customer passwords use Argon2id and require at least 12 characters.
- Existing customer scrypt hashes are upgraded to Argon2id after a successful login.
- Session tokens are random and stored as SHA-256 digests. Production cookies use the `__Host-` prefix with `HttpOnly`, `Secure`, and `SameSite=Strict`.
- Login and registration attempts are rate-limited by hashed IP and normalized email.

## Mandatory deployment configuration

1. Set `NODE_ENV=production` behind HTTPS.
2. Set `KZ_AUTH_ENCRYPTION_KEY` to a securely generated, stable 32-byte key (Base64 or 64-character hex).
3. Keep that key in a secrets manager or private host environment. Back it up securely and never commit it to Git.
4. Install production dependencies with `npm install`.
5. Keep `data/` on encrypted, persistent storage and maintain protected backups. Never publish `data/db.json`.
6. Run exactly one application instance while the JSON store is in use.

Changing or losing `KZ_AUTH_ENCRYPTION_KEY` makes existing encrypted TOTP secrets unreadable. Key rotation requires a controlled re-encryption procedure.

## Known gaps — do not represent these as implemented

- Customer email verification and password-reset delivery are not implemented.
- Optional customer TOTP, passkeys/WebAuthn, and administrator passkeys are not implemented.
- Google sign-in validates the Google ID token audience, issuer, expiry, and verified email; this is not a full OIDC authorization-code + PKCE + state/nonce implementation.
- The JSON file is not a transactional multi-user database. Multi-instance hosting, horizontal scaling, and reliable cross-process concurrency require migration to PostgreSQL and a distributed rate limiter such as Redis.
- There is no append-only, hash-chained security audit log or full active-device management UI.
- Strict nonce-based CSP, HIBP password screening, CAPTCHA/Turnstile, email alerts for new devices, and an independent ASVS/penetration assessment remain outstanding.

## Verification status

The source and inline browser scripts were checked for syntax and key security-control presence. This does not replace running the service with its production dependencies, a staging smoke test, or an independent security assessment. No production deployment was performed.
