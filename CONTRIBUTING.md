# Contributing to Beancount Studio

Thank you for your interest in contributing to **Beancount Studio**!

## Branching Model (GitHub Flow)

We use a simple, contributor-friendly **GitHub Flow** workflow:

- **`main`** is the single source of truth — always stable, passing CI, and releasable.
- Direct pushes to `main` are restricted via branch protection.
- External contributors should **fork** the repository and create a short-lived branch from `main`.

### Branch Naming Convention

| Prefix | Purpose | Example |
| :--- | :--- | :--- |
| `feat/` | New features | `feat/recurring-templates` |
| `fix/` | Bug fixes | `fix/fava-port-cleanup` |
| `docs/` | Documentation updates | `docs/readme-screenshots` |
| `refactor/` | Code restructuring | `refactor/importer-rules` |
| `chore/` | Tooling, CI, dependencies | `chore/bump-deps` |

### Pull Request Process

1. Fork `staraire/obsidian-beancount-studio` and clone your fork.
2. Create a branch from `main`:
   ```bash
   git checkout -b feat/your-feature
   ```
3. Make your changes and run local verification:
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```
4. Commit using clear [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `chore:`, etc.).
5. Push your branch and open a Pull Request targeting **`main`**.
6. Wait for the **CI** workflow (`verify`) to pass and address any review comments.
7. Maintainers will merge PRs using **Squash and merge**.

## Internationalization (i18n) Guidelines

Beancount Studio supports **English** (default for all non-Chinese languages) and **Simplified Chinese**.

- Wrap all user-facing strings with `bi(zh, en)` or `biFmt(zh, en, params)` from `src/i18n`.
- Never hardcode Chinese-only UI text, notices, error messages, or exported HTML copy.
- Keep parser tokens for real-world bank/Alipay/WeChat CSV headers intact.

## Releases

Releases are automated via GitHub Actions (`.github/workflows/release.yml`):

1. Update `version` in `manifest.json`, `package.json`, and `versions.json`.
2. Update `CHANGELOG.md`.
3. Tag and push a semver tag (e.g. `v1.1.0`):
   ```bash
   git tag v1.1.0
   git push origin v1.1.0
   ```
4. GitHub Actions builds `dist/main.js`, `dist/manifest.json`, and `dist/styles.css` and publishes the release automatically.
