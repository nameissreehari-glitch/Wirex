# RuView Educational WiFi Sensing Lab
project sub branch
A local-first educational prototype for learning how synthetic WiFi Channel State Information (CSI)-like amplitude windows can be filtered and classified. The simulation pipeline is functional; it must not be interpreted as a validated sensing product.

## Project structure


changes made by aromal
nameissreehari


```text
backend/
  app/                 FastAPI routes, auth, settings, SQLite, simulation
  tests/               Backend unit and API integration tests
  requirements.txt
frontend/
  src/                 React app, chart validation, responsive styles
  index.html
  package.json
  tailwind.config.js
  postcss.config.js
  vite.config.js
.env.example
README.md
```

## What works

- React dashboard with live charts fed by the backend WebSocket.
- Python simulator generates synthetic CSI-like amplitude windows for empty, stationary, moving, and walking scenarios.
- SciPy Butterworth filtering and an explicitly heuristic variation-threshold estimator.
- FastAPI health, login, simulation, signal, presence, motion, sensor, experiment, CSV export, and deletion endpoints.
- SQLite stores experiment metadata only. Raw signal windows are not persisted.
- Password-protected administrative API and WebSocket.
- Live hardware is reported unavailable; no board support or real measurements are fabricated.

## Architecture

```text
Browser (React + Recharts)
    | REST + authenticated WebSocket
    v
FastAPI (local API and admin auth)
    |-- NumPy synthetic CSI-like source
    |-- SciPy filter + heuristic baseline
    `-- SQLite experiment metadata (no raw signal data)

ESP32-S3 live CSI adapter: unavailable / not implemented
```

## Requirements

- Python 3.10+
- Node.js 18+
- A modern browser
- No ESP32 board is needed for simulation mode.

## Setup

1. Copy `.env.example` to `.env` in the project root. Set a unique `RUVIEW_ADMIN_PASSWORD` and a random `RUVIEW_AUTH_SECRET` (at least 32 characters). Do not expose the development server to an untrusted network.
2. Start the API:

   ```powershell
   cd backend
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```

3. In another terminal, start the UI:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

4. Open the Vite URL (normally `http://127.0.0.1:5173`) and sign in with the configured admin password. API documentation is at `http://127.0.0.1:8000/docs`.

The database path is controlled by `RUVIEW_DATABASE_PATH`; relative paths resolve from the project root regardless of the current directory.

## Configuration and security

| Variable | Purpose | Default |
|---|---|---|
| `RUVIEW_ADMIN_PASSWORD` | Required admin login password | Unset (login disabled) |
| `RUVIEW_AUTH_SECRET` | HMAC key used to sign 8-hour bearer sessions | Unset (auth unavailable) |
| `RUVIEW_DATABASE_PATH` | SQLite metadata database | `backend/ruview.sqlite3` |
| `RUVIEW_LOCAL_ONLY` | Health/status indicator | `true` |
| `RUVIEW_LIVE_SOURCE_ENABLED` | Advertise a configured live source | `false` |

Bind the API to loopback for local use. Authentication tokens are held in browser local storage; use only on a trusted local machine. This prototype does not provide production-grade account management, TLS, CSRF defenses, or network isolation.

## Simulation and estimates

Each stream message contains 64 synthetic amplitude values. NumPy generates the scenario-dependent signal; SciPy applies a third-order Butterworth low-pass filter. The standard deviation of that filtered window drives a fixed-rule presence and motion baseline. The confidence number is a normalized score, **not** a calibrated probability. It has not been evaluated against participant data.

## Hardware

Live integration is deliberately unavailable in this release. ESP32-S3 CSI capability depends on board, firmware, SDK, and CSI configuration. Verify the official documentation for the exact board and firmware before building a source adapter. Any future live adapter must validate packet shape, timestamps, numeric ranges, dropped samples, consent, and local-network boundaries. Do not use this prototype to monitor adjacent rooms or identify people.

## API summary

All routes except health and login require `Authorization: Bearer <token>` unless noted.

| Method | Route | Description |
|---|---|---|
| `GET` | `/api/health` | Application health (public) |
| `POST` | `/api/auth/login` | Exchange admin password for a signed session |
| `GET` | `/api/sensors` | Simulation and live source status |
| `GET` | `/api/simulation/status` | Simulation state |
| `POST` | `/api/simulation/start` | Start/change scenario (`condition`) |
| `POST` | `/api/simulation/stop` | Stop simulation |
| `GET` | `/api/signals/latest` | Most recent sample (409 until simulation produces one) |
| `GET` | `/api/presence`, `/api/motion` | Experimental estimates |
| `WS` | `/api/ws/stream?token=...` | Authenticated 750 ms sample stream |
| `POST` | `/api/experiments` | Start metadata record (simulation works; live is unavailable) |
| `POST` | `/api/experiments/{id}/stop` | Stop experiment |
| `GET` | `/api/experiments` | List records |
| `GET` | `/api/experiments/export` | CSV metadata export |
| `DELETE` | `/api/experiments` | Delete all experiment metadata |

## Database

SQLite contains only `experiments`: label, mode, start/end timestamps, sample count, and status. Signal arrays and participant identifiers are not written to the database. Deleting data removes experiment records.

## Tests

```powershell
cd backend
pytest
cd ..\frontend
npm test
npm run build
```

## Project report outline

1. Problem statement and educational goals
2. Related work and CSI fundamentals
3. Privacy, consent, threat model, and ethical boundaries
4. System architecture and implementation
5. Synthetic signal model and processing pipeline
6. Evaluation protocol and limitations
7. Results (clearly separate simulated from validated sensor data)
8. Future work: board-specific live adapter, consent workflow, and controlled evaluation
