# Contributing to CriSco

Thank you for your interest in contributing to **CriSco**! Please follow these guidelines to keep the codebase clean and reliable.

## Getting Started
1. **Fork** the repository and create a feature branch from `main`:
   ```bash
   git checkout -b feat/your-feature-name
   ```
2. Install dependencies in both `server/` and `mobile/`:
   ```bash
   cd server && npm install
   cd ../mobile && npm install
   ```
3. Copy `server/.env.example` to `server/.env` for local configuration. Never commit `.env` files, database binaries (`*.db`), or credentials.

## Quality Checks Before Opening a PR
Run all checks locally before pushing:
```bash
# Backend checks
cd server
npm run typecheck
npm run build

# Mobile checks
cd ../mobile
npm run typecheck
```

## Pull Request Rules
- Keep PRs focused on a single feature, bug fix, or improvement.
- Describe **what** changed, **why** it is needed, and **how** you tested it using the PR template.
- Ensure GitHub Actions CI passes on all checks.
- Follow the [Code of Conduct](CODE_OF_CONDUCT.md).
