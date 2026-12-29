# CriSco — Live Cricket Scoring, Analytics & Tournament Platform

[![CriSco CI](https://github.com/Ashmit-Patil/CriSco/actions/workflows/ci.yml/badge.svg)](https://github.com/Ashmit-Patil/CriSco/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-00896B.svg)](LICENSE)
[![Download Android APK](https://img.shields.io/badge/Download-Android%20APK-22E584?logo=android&logoColor=003839)](https://github.com/Ashmit-Patil/CriSco/releases/latest)
[![Live API](https://img.shields.io/badge/API-Render%20Live-003839)](https://crisco-aiao.onrender.com/health)

**CriSco** is a full-stack mobile application (**Expo / React Native + TypeScript**) and real-time backend API (**Node.js + Express 5 + SQLite + WebSockets**) built for scoring **Professional** and **Gully** cricket matches, tracking career player analytics, and hosting multi-team tournaments and bilateral series.

---

## Live Links & Downloads

- **Android App (Free Direct Install):** [Download Latest APK](https://github.com/Ashmit-Patil/CriSco/releases/latest)
- **Live Cloud Backend:** `https://crisco-aiao.onrender.com` ([Health Check](https://crisco-aiao.onrender.com/health))
- **Privacy Policy:** [PRIVACY_POLICY.md](PRIVACY_POLICY.md)

---

## Core Features

- **Dual Scoring Modes (`Pro` & `Gully`):**
  - **Professional:** Interactive left/right-handed Outfield Wagon Wheel tap capture, full 11-player + sub/impact squads, and rich commentary.
  - **Gully / Turf:** Fast tap scoring supporting **1 batter (solo mode)** or **2 batters**, plus seamless switching anytime mid-innings.
- **Complete Cricket Rule Engine:**
  - Ball-by-ball extras (`Wide`, `No Ball`, `Bye`, `Leg Bye`), `Half Cross` strike logic, undo last ball, live ball editing, batter rectification, and **mid-over Bowler Retired Hurt** teammate replacement within the same over.
- **Real-Time Match Center & Analytics:**
  - WebSocket (`/ws`) live match updates across **Info**, **Live Commentary**, **Scorecard**, **Squads**, **Overs**, and **Graphs** (Worm, Run Rate, Partnerships, Wagon Wheel, Win Probability).
- **Tournaments & Bilateral Series Engine:**
  - Automated fixture generation, Net Run Rate (NRR) points table, 15 Batting & Bowling leaderboards, MVP (`/10`) calculation, and Man of the Match / Tournament awards.
- **Verified Accounts & Team Hub:**
  - Email-ID authentication (Firebase Email Verification or SMTP/Brevo/Resend OTP), SVG CAPTCHA protection, password reset, team invite links (`Player` & `Captain`), `#` unregistered guest slots auto-claimed on verified signup, and in-app permanent profile deletion.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Mobile & Web** | Expo SDK 58, React Native 0.88, Expo Router (animated transitions), `expo-image` lazy WebP/disk caching, skeleton loaders, optimistic UI |
| **Backend API** | Node.js 22+, Express 5, TypeScript, Zod, Brotli (`br`) compression, tiered `express-rate-limit`, Helmet, RBAC, Idempotency-Key |
| **Caching & Scaling** | Redis (`ioredis` cache + WS Pub/Sub) with bounded memory fallback, background job queue, Node `cluster` & Nginx LB config (`deploy/nginx-lb.conf`) |
| **Real-Time** | WebSockets (`ws`) match broadcast rooms (Redis Pub/Sub horizontal scaling ready) |
| **Database & Backups** | Built-in `node:sqlite` (`WAL` mode + safe pre-migration rollback), PostgreSQL snapshot sync, automated rolling backups (`backups/`) |
| **Auth & Security** | **Argon2id** hashing (auto-upgrading legacy `scrypt`), JWT + `HttpOnly` secure cookies, SVG CAPTCHA, RBAC, Circuit Breakers |
| **Observability** | Structured JSON logging, OpenTelemetry (`traceparent`), API timeouts, `GET /metrics` & `GET /health` p95 latency tracking |
| **Cloud & CI/CD** | Render Docker hosting, Expo EAS Builds (`.aab` & `.apk`), GitHub Actions CI + integration tests + smoke-check rollback |

---

## Project Structure

```text
CriSco/
├── .github/                  # GitHub Actions CI + Issue/PR templates
├── mobile/                   # Expo React Native app (Android, iOS, Web)
│   ├── app/                  # File-based routes (tabs, auth, create, match, scorer, team, player)
│   ├── src/components/       # ScorerConsole, OutfieldMap, CricbuzzGraphs, CriScoIcons, OtpWidgets
│   ├── src/context/          # Auth state & token management
│   ├── src/services/         # REST API & WebSocket client
│   └── eas.json              # EAS preview (.apk) & production (.aab) build profiles
├── server/                   # Express 5 + WebSocket API server
│   ├── src/db/               # SQLite schema & safe migrations
│   ├── src/routes/           # auth, users, teams, matches, tournaments
│   ├── src/utils/            # cricketEngine, tournamentEngine, otpDelivery, security
│   └── Dockerfile            # Production Node 22 container image
├── render.yaml               # Render service blueprint
├── PRIVACY_POLICY.md         # App privacy policy
├── CONTRIBUTING.md           # Contribution & PR workflow rules
├── CODE_OF_CONDUCT.md        # Community standards
├── SECURITY.md               # Security & vulnerability disclosure policy
└── LICENSE                   # MIT License
```

---

## Local Development Setup

### Prerequisites
- **Node.js `>= 22.14.0`** (required for built-in `node:sqlite`)
- **npm** (`>= 10`)

### 1. Start the Backend Server
```bash
cd server
npm install
cp .env.example .env
npm run dev
```
The API & WebSocket server listens on `http://localhost:4000` (`GET /health`).

> In local development (`NODE_ENV !== 'production'`), if no email provider is configured in `server/.env`, generated verification OTPs are logged to the backend console. Setting `FIREBASE_EMAIL_VERIFY=true` + `FIREBASE_WEB_API_KEY` enables live Firebase email link verification (up to 1,000 free/day).
>
> **Persistent Storage on Ephemeral Hosts (Render Free Tier):** Locally, CriSco uses embedded `node:sqlite` (`server/data/crisco.db`). When deploying to ephemeral containers (such as Render Free Web Services), set `DATABASE_URL` to a free PostgreSQL connection string (e.g., Neon or Supabase) so SQLite snapshots automatically sync and restore across container restarts (`GET /health` reports `"persistence": "postgres-snapshot"`).

### 2. Start the Mobile / Web App
```bash
cd mobile
npm install
npm run start        # LAN mode for Expo Go (auto-detects Wi-Fi IP)
npm run web          # Preview in desktop browser
```

---

## Building for Production

- **APK (Direct Install):**
  ```bash
  cd mobile && eas build --platform android --profile preview
  ```
- **Google Play Store (`.aab`):**
  ```bash
  cd mobile && eas build --platform android --profile production
  ```

---

## Governance & Legal

- [Contributing Guidelines](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security Policy](SECURITY.md)
- [Privacy Policy](PRIVACY_POLICY.md)
- [MIT License](LICENSE)
