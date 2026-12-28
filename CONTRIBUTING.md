# Contributing to `wrkl`

Thank you for helping make `wrkl` the cleanest open-source multi-agent software factory!

## Local Setup

Requirements: **Node.js >= 22**, **Git**, and optionally **Python 3** (for the zero-dependency embedded terminal PTY and extension `.zip` bundler).

```bash
git clone https://github.com/useworkloom/wrkl.git
cd wrkl
npm run verify
```

Zero `npm install` step is required — `wrkl` has **zero external runtime dependencies**.

## Running Locally

```bash
# Zero-key interactive demo (seeded wave, To-Dos, Pulses, Studio UI)
node bin/wrkl.mjs demo

# Run against your own repository
node bin/wrkl.mjs init --dir /path/to/repo
node bin/wrkl.mjs up --dir /path/to/repo
```

## Pull Request Checklist

1. Keep runtime dependencies at zero (`package.json` must remain lightweight and portable).
2. Add or update integration tests in `test/wrkl.test.mjs` covering your behavior.
3. Run `npm run verify` (`scripts/public-audit.sh` + `node --test`) and ensure 100% pass with zero `.skip` or `.only`.
4. Never commit `.env*`, API keys, or machine-specific paths.
