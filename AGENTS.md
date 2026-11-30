# AGENTS.md

Guidance for AI coding agents (and humans) working on **Post Office**, a web frontend for a
Postfix + Dovecot + MariaDB mail server. Users log in with their mail credentials, manage their own
password and list memberships; domain and list managers administer accounts, aliases, mailing lists
and send-only addresses; global admins manage domains, TLS policies and the blacklist.

The user guide lives in `.phpdoc/guide/` (built with `composer phpdoc:build`, published to GitHub Pages).
When making changes, always add them to the changelog (`.phpdoc/guide/changelog.rst`) under the section "Unreleased";
create it if it doesn't exist.

## Stack

- PHP ≥ 8.4, Symfony 7.4, Doctrine ORM 3, MariaDB 11.8.
- Twig + Bootstrap 5 (`bootstrap_5_layout.html.twig` extended by `templates/form/theme.html.twig`).
- **No Node build step.** Frontend assets go through AssetMapper + `importmap.php`
  (Stimulus, Turbo, Bootstrap, DataTables 3, GSAP). Add JS packages with `bin/console importmap:require`.
- Stimulus controllers in `assets/controllers/` are auto-registered (`foo_bar_controller.js` → `data-controller="foo-bar"`).
- Icons via Symfony UX Icons, stored locally in `assets/icons/` (mostly `mdi:`). Import new ones with
  `bin/console ux:icons:import mdi:<name>` — production ignores missing icons, tests don't.
- DNS lookups via `mikepultz/netdns2` (`dns_get_record()` can't do TLSA/DNSSEC).
- Self-updating via `opencultureconsulting/updater` (`composer app:upgrade` → `post-upgrade-cmd` runs migrations
  and `asset-map:compile`).
- Local development runs in **DDEV** (nginx-fpm, PHP 8.4, MariaDB, Mailpit). Run commands as
  `ddev exec php bin/console …` / `ddev exec php bin/phpunit` (`bin/console` isn't executable inside the container).

Deliberately **not** used (removed on purpose — don't reintroduce without asking):
`omines/datatables-bundle`, `symfony/messenger`, `symfony/notifier`, jQuery, any JS bundler.

## Quality gates

All code must pass, and CI (`.github/workflows/`) enforces:

| Tool | Command | Level |
|---|---|---|
| PHPUnit | `ddev composer phpunit:check` | all green; needs the DDEV database (or `DATABASE_URL` in `.env.test.local`) |
| PHPStan | `composer phpstan:check` | level 10 + strict rules, doctrine & symfony extensions |
| Psalm | `composer psalm:check` | errorLevel 1, `findUnusedCode` |
| PHPMD | `composer phpmd:check` | cleancode, codesize, design, naming |
| PHP_CodeSniffer / PHP-CS-Fixer | `composer phpcs:check`, `composer php-cs-fixer:check` | PSR-12 |
| Twig | `bin/console lint:twig templates` | |

If PHPMD complexity values don't change after edits, PDepend's cache is stale: `ddev exec rm -rf ~/.cache/pdepend`.

## Code conventions

- Every PHP file: GPL-3.0 header, `declare(strict_types=1);`, full docblocks (summary + `@param`/`@return`/`@throws`).
  JS files carry the same license header (`/*! … */`).
- Use `#[\Override]` on overridden methods, typed class constants, `final` controllers.
- **Entities** (`src/Entity/`) keep properties `private` and expose them read-only through the magic
  `App\Trait\Getter` (`__get`/`__isset`), documented with `@property-read` on the class. State changes go through
  explicit methods. Shared behaviour in `src/Entity/Trait/` (`Identifiable`, `Switchable`).
- **Forms** never bind entities directly: a DTO in `src/Form/Model/*Data.php` (with validation attributes and a
  `fromAccount()`-style factory) is bound to a type in `src/Form/Type/`. Services (`src/Service/AccountManager`,
  `MembershipManager`, …) apply the DTO to entities.
- **Authorization** lives in voters (`src/Security/Voter/AccountVoter`, `DomainVoter`) and `ManagerPolicy`;
  controllers use `#[IsGranted(...)]`, templates use `is_granted()`. Don't duplicate permission logic in templates.
- Configuration via env vars mapped to parameters in `config/services.yaml`
  (`ADMIN_IDS`, `MAIL_HOSTNAME`, `DKIM_SELECTORS`, `DNS_RESOLVERS`, `MAILER_DSN`).
- Translations: English and German (`translations/messages.{en,de}.yaml`, `validators.{en,de}.yaml`) with
  **camelCase keys**. Every user-visible string goes through `|trans`; always add both languages.
- No changes on `main` branch. If the current branch is `main`, create a new one and switch to that.

## Frontend patterns

- **Tables**: every table is a DataTables 3 table. Render a plain `<table>` with all rows in Twig, then put
  `{{ datatable.attributes({...}) }}` (from `templates/macros/datatable.html.twig`) on a **wrapper `<div>`**,
  never on the `<table>` itself (DataTables moves the table and Stimulus would reconnect endlessly). Client-side
  processing, column options via `<th data-orderable="false" data-searchable="false">`, no colspan rows in `<tbody>`.
  Bulk actions use checkboxes inside the table.
- **Destructive actions**: `<form data-controller="confirm" data-confirm-message-value="…" data-action="confirm#ask">`
  (Bootstrap modal in `base.html.twig`). Every POST form carries a CSRF token.
- **Password fields**: every `PasswordType` gets a show/hide button automatically through the `password_widget`
  block in `templates/form/theme.html.twig` + `password_visibility_controller.js`. The hand-written login and
  change-password forms use the animated bear (`auth_controller.js`) instead.
- Reusable snippets go to `templates/components/` (included, with documented variables in a header comment);
  partials prefixed with `_` live next to the pages that use them.
- Turbo is on: controllers must clean up in `disconnect()` and not leave sensitive state in Turbo's page cache.
- **URLs must never end with a domain** (Turbo 8 refuses `.zip`/`.mov` endings, nginx blocks `.sh`, `.sql`, …),
  e.g. `/manage/domain/{domain}/accounts`. Never put values that may start with a dot (TLS policy domains like
  `.example.com`) in URL paths — nginx returns 403 for `/.`; use query/form parameters. Functional tests bypass
  nginx, so check such routes in the browser.

## Database

- Every schema change needs a Doctrine migration (`bin/console make:migration`). MariaDB DDL commits implicitly,
  so migrations are non-transactional (`transactional: false`).
- Tests build the database from the migrations; `MigrationsTest` fails if mapping and migrations diverge.
- `mailserver/` contains the Postfix/Dovecot (2.3 and 2.4) configs that read this schema, documented in
  `.phpdoc/guide/mailserver/`. **Keep configs, docs and schema in sync.**
- Usernames and domains are stored lower case (Dovecot uses the stored spelling for `mail_home`); usernames are
  limited to `[a-z0-9._-]` without leading/trailing/double dots.
- Passwords: bcrypt, max 72 bytes (Symfony would pre-hash longer ones, Dovecot doesn't).

## Domain rules (prior decisions)

- Account `type` column: mailbox / alias / list / sendonly.
- Global admins come from `ADMIN_IDS`. Only admins appoint domain managers; domain managers appoint list managers.
  Any enabled mailbox of any domain can be a manager (`Account::canBeManager()`), but manager suggestions only list
  the domain's own mailboxes (no cross-domain enumeration).
- Disabling an account suspends its manager roles (kept, reactivated on enable); only deletion revokes them.
- Users cannot join lists themselves (only list managers add members), but may leave.
- Only admins (and the user themselves) can set a new password for an existing account
  (`AccountVoter::CHANGE_PASSWORD`); domain managers only set initial passwords.
- Deleting a mailbox doesn't remove the maildir — the UI only warns. Deleting the last member of a catch-all list
  deletes the list (also in other domains). Deletion cleans up `+` addresses (`AccountAddresses`).
- **Email to selected recipients** is sent synchronously with the user's own SMTP credentials (password kept from
  login, encrypted in the session), one message per recipient over one SMTP connection. Recipients Postfix would
  reject are skipped (`AddressDeliverability`); rejected recipients are reported without stopping the others;
  sending is refused unless the SMTP server authenticated the user.
- The DNS health check (`src/Dns/`, MX/PTR/DNSSEC/DANE/SPF/DKIM/DMARC/MTA-STS/TLS-RPT) is admin-only.

## Tests

- Functional tests in `tests/Controller/` use fixtures from `tests/TestData.php`.
- External services are replaced in `when@test` (`config/services.yaml`): `FakeResolver` for DNS,
  `NullSubmissionTransportFactory` for SMTP. Never hit real DNS or mail servers in tests.
- Add or extend tests with every behaviour change.
