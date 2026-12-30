# Changelog

All notable changes to img-man are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.2.0] - 2026-12-30

### Breaking
- **Dashboard sign-in is now off for every member except the owner.** After upgrading, the owner turns on "Dashboard access" (Settings → Team) for members who use `/signin`; each gets a temporary password. Members can no longer use Google or GitHub sign-in. Embed access tokens work as before.


### Added
- **Embedded asset picker** (`/embed/picker`) for a single folder, using a short-lived token from `POST /api/v1/picker/token`. See [docs/asset-picker.md](docs/asset-picker.md). `/embed?apiKey=` is deprecated.
- Replace an asset's file and keep its id and URL. Versions can be switched back to; the newest 10 are kept. Also `POST /api/v1/assets/{id}/replace` and `/replace/confirm`.
- Editor "overwrite", resize and revert now add a version instead of writing over the file.

### Changed
- `POST /api/v1/upload/complete` finishes a signed URL upload. **Call it after the PUT**: until then the asset is hidden from lists and not counted or processed. `/api/v1/assets/{id}/process` also completes it.

### Fixed
- `POST /api/v1/upload/signed-url` failed with a 500 and created no asset.
- Folder filtering: `GET /api/v1/folders?parent=` returned every folder.
  `parent` and `folder` are now accepted, with `recursive` and
  `includeSubfolders` for the whole subtree.
- The API playground's endpoints now match the routes that exist, and its
  response viewer no longer shows CSS class names as text.

### Changed
- **Breaking:** `GET /api/v1/assets` and `/folders` answer `400` to an unknown
  query parameter instead of ignoring it.
- `url` imports through `POST /api/v1/assets` accept only images up to 50 MB
  from public addresses.
- Asset responses include `publicUrl`.

### Security
- Upload confirmation and asset updates only accept storage keys of your own organization.
- `/api/transform` respects private assets and no longer asks caches to keep files for a year.
- `/api/v1/ai/*` runs as the API key, not as the signed-in browser user.
- Deleting an asset keeps files that a copy still uses.
- Share link passwords are now required by the server, not only by the share page.
- Folder shares could be browsed outside the shared folder.
- A folder limit on an API key was never saved. It is now saved and enforced on
  the v1 API. **Re-issue any key you meant to limit:** existing keys have no
  limit. A limited key cannot mint access tokens, use the dashboard upload or
  team routes, or run AI or face-naming operations.
- `url` imports could be pointed at the server's own network.
- `POST /api/v1/auth/token` could issue a token for a user of another
  organization, giving that organization's key access to their workspace. It now
  refuses, and tokens are honoured only while their user belongs to the token's
  organization (this also ends tokens held by removed members).
- Changing or removing a team member could rewrite the account of a user who
  belongs to another organization. Those writes are now limited to your own.
- **Breaking:** minting access tokens now needs an API key with `write`
  permission. Keys are created read-only by default, so check the key your
  embed integration uses before upgrading.

### Added
- CI: blocking Docker build + container smoke-test job.
- Security workflow: Gitleaks (PR diff + weekly full-history scan),
  npm audit (advisory), dependency review (blocks new criticals),
  CycloneDX SBOM artifact.
- Release pipeline: tag-triggered multi-arch (amd64/arm64) images to
  GHCR and (optionally) Docker Hub, with Trivy pre-publish scan,
  build provenance + SBOM attestations, and an auto-generated GitHub
  Release.
- Dependabot for npm (root + workspaces) and GitHub Actions, grouped
  weekly.
- Public docs: architecture, configuration, upgrading, releases,
  support matrix, repository maintenance, GitHub repository setup.
- `copyText()` clipboard helper with `execCommand` fallback so copy
  buttons work inside iframes (embedded dashboard).

### Changed
- GitHub Actions upgraded to Node-24-runtime majors: `actions/upload-artifact@v7`,
  `actions/download-artifact@v8`, `actions/dependency-review-action@v5`,
  `docker/build-push-action@v7`, `docker/login-action@v4`,
  `docker/metadata-action@v6`, `docker/setup-buildx-action@v4`,
  `docker/setup-qemu-action@v4`.
- Documentation: enabling the repository Dependency Graph is now called
  out as the fix for the `dependency-review` "not supported on this
  repository" failure (it is a repository setting, not a workflow bug).
- Docker image now runs as the unprivileged `node` user and ships a
  `HEALTHCHECK` against `/api/health/live`.
- Docker Compose defaults `HEALTHCHECK_REQUIRE_STORAGE=0` so a fresh
  self-host stack reports healthy before a bucket exists, supports
  `IMAGEMAN_IMAGE` override for running published images (no local build),
  and passes through `IMGMAN_BOOTSTRAP_EMAIL`/`IMGMAN_BOOTSTRAP_PASSWORD`.
- `.env.example` gained `ASSET_URL_SIGNING_SECRET` (already read by the
  storage layer; previously only documented in compose).
- CI's container job is now a real Docker Compose integration smoke test
  (app + MongoDB, live and ready assertions, guaranteed cleanup).
- Release pipeline: rejects tags not reachable from `main`, adds a
  baseline-gated lint step (86 pre-existing React Compiler diagnostics
  allowed, new errors block), a blocking full-history Gitleaks job,
  per-architecture (amd64 + QEMU-emulated arm64) boot smoke tests and
  Trivy scans before any push, and a shared GHA build cache.
- README: bootstrap-credential guidance no longer advertises the default
  password; Docker image docs distinguish pre-release and post-release
  availability.

### Fixed
- Copy-to-clipboard silently failed inside embedded iframes when the
  Clipboard API was blocked by permissions policy or an insecure
  context.

### Notes
No official releases have been published yet; `0.1.0` in `package.json`
becomes `v0.1.0` when the first release tag is pushed.
