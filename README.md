# CriSco — Cricket Scoring, Player Stats & Tournament Platform

**CriSco** is a full-stack mobile application (Expo / React Native + TypeScript) and real-time backend API (Node.js + Express + SQLite + WebSockets) built for scoring **Professional** and **Gully** cricket matches, tracking player/tournament statistics, and hosting tournaments.

## Project Structure

- `server/` — Express 5 + TypeScript + `node:sqlite` + WebSocket (`ws`) API server
  - `src/db/database.ts` — SQLite schema & WAL mode setup
  - `src/utils/security.ts` — `scrypt` password hashing, JWT auth, SVG CAPTCHA
  - `src/utils/cricketEngine.ts` — Ball-by-ball engine, strike rotation (`half_criss_run`), scorecard, partnerships, fall of wickets, graphs, and MVP `/ 10` calculator
  - `src/utils/tournamentEngine.ts` — Tournament points table (NRR), 15 Batting & Bowling leaderboards, career profiles, trophies & badges
- `mobile/` — Expo Router (Android, iOS, and Web) mobile app
  - `src/components/ScorerConsole.tsx` — Dark-mode scorer interface + Gully Voice Mic keyword parser + error rectification
  - `src/components/OutfieldMap.tsx` — Interactive Professional Cricket Outfield map with Left/Right batter mirror flip
  - `src/components/CricbuzzGraphs.tsx` — Ball Map, Win Probability, Partnerships, Overs, Run Rate, and Worm charts
  - `app/` — Cricbuzz-inspired Match Center (`Info`, `Live`, `Scorecard`, `Squads`, `Overs`, `Graphs`), Tournament Hub (`Matches`, `Point Table`, `Stats`, `Squads`), Clickable Player & Team profiles, and Auth (`Sign Up` with CAPTCHA + Email Verification, `Sign In` with Email + Password)

## Running Locally

### 1. Start the Backend Server
```bash
cd C:\dev\CriSco\server
npm run dev
```
The API & WebSocket server listens on `http://localhost:4000`.

### 2. Start the Mobile App (Expo)
```bash
cd C:\dev\CriSco\mobile
npm run web      # Preview in browser
npm run android  # Run on Android device/emulator
```

## Publishing to Google Play Store (Android AAB)

`mobile/app.json` and `mobile/eas.json` are pre-configured (`com.crisco.app`, `RECORD_AUDIO`, photo library permissions, `app-bundle` production profile):

```bash
cd C:\dev\CriSco\mobile
npm install -g eas-cli
eas login
eas build -p android --profile production
```
Upload the resulting `.aab` bundle to Google Play Console. Set `EXPO_PUBLIC_API_URL` to your HTTPS production API URL and `JWT_SECRET` + `NODE_ENV=production` on your server.

### Email ID Verification & OTP Delivery
CriSco uses **Email ID** for account registration, login, password resets, and verified squad additions, and enforces email verification during **Sign Up** and **Forgot Password**.

1. **Firebase Email Verification (₹0 — 1,000 free verification emails/day on Spark, Active):** Configure your Firebase web keys (`FIREBASE_WEB_API_KEY`, etc.) and enable **Authentication → Sign-in method → Email/Password** in Firebase Console.
2. **Email OTP via SMTP / Brevo / Resend (₹0):** Optionally set `SMTP_USER` + `SMTP_PASS` (Gmail App Password) or `BREVO_API_KEY` / `RESEND_API_KEY` in `C:\dev\CriSco\server\.env`.

> In local development (`NODE_ENV !== 'production'`), if no email provider is active in `.env`, the backend logs generated OTPs solely to the server terminal. In production, the server requires an active email provider.
