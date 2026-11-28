# PinCraft

A small starting point for a personal app that prepares Pinterest Pins. Pinterest authentication and publishing are deliberately not included yet.

> PinCraft is currently in active development. The interface helps prepare a Pin today; direct Pinterest publishing will be added in a future release.

## Run locally

1. Install the project packages with `pnpm install`.
2. Start the development server with `pnpm dev`.
3. Open the local address Vite prints in the terminal (usually `http://localhost:5173`).

Use `pnpm build` to check the TypeScript code and produce an optimized production build in `dist/`.

## Run the local backend

The Express backend provides the Pinterest OAuth foundation and runs separately from the GitHub Pages frontend.

1. Copy `server/.env.example` to `server/.env`.
2. After Pinterest approves the app, replace only the placeholder values in `server/.env` with your Pinterest client ID and client secret. Keep this file private; it is ignored by Git.
3. Start the backend with `pnpm dev:server`. It listens on `http://localhost:3000`.

The registered redirect URI is `http://localhost:3000/auth/pinterest/callback`. Until the client ID and secret are configured, the OAuth routes return a safe configuration message and do not start an authorization exchange. The frontend remains usable on GitHub Pages without this local backend.

Use `pnpm build:server` to type-check the backend.

## Project layout

- `src/main.tsx` attaches React to the HTML page.
- `src/App.tsx` contains the PinCraft home page and its small amount of local UI state.
- `src/styles.css` contains the page styling.

Keeping the first version in these three files makes it easy to see where to add features as PinCraft grows.
