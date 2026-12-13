# Security

Report security issues privately through [GitHub Security Advisories](https://github.com/sanjay7978/DEV-PULSE/security/advisories/new). If that route is unavailable, contact the repository owner privately to arrange a secure channel.

Describe the affected version or deployment, the potential impact and the conditions necessary to verify the issue. Use synthetic data and remove tokens, cookies, personal information and private repository details.

## Deployment settings

Set a high-entropy secret in `ANON_HASH_SALT` before serving public traffic. IP quota keys use an HMAC. Buckets expire when their hourly or UTC daily window ends and are deleted by opportunistic cleanup as traffic continues. Rotating the secret resets IP-derived counters.

Repository homepage probes default to disabled, and demo reachability is recorded as unchecked. Set `HOMEPAGE_PROBES=enabled` only with an outbound firewall or equivalent network policy that permits public Internet HTTP and HTTPS and denies local, internal and metadata destinations.
