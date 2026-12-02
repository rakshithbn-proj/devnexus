# Building DevNexus from Source

## Prerequisites

| Tool | Version | Install |
|---|---|---|
| **Node.js** | 20+ | https://nodejs.org/ (LTS) |
| **npm** | 10+ | ships with Node.js |
| **Git** | any | only needed to clone the repo |

## Steps

```bash
git clone https://github.com/rakshithbn-proj/devnexus.git
cd devnexus
npm ci
npm run build
```

This compiles TypeScript into `out/`. The server entry point is `out/mcp/server.js`.

## Portable Windows executable

Packaging requires **Windows x64 and Node.js 25.5+** for Node's built-in
`--build-sea` support. Normal TypeScript/MCP/extension builds still support
Node.js 20+.

```powershell
npm ci --ignore-scripts
npm run package:cli
```

The build bundles the operation runner and dependencies with esbuild, embeds
them with the current Node.js runtime, and produces `dist\devnexus.exe` and
`dist\devnexus-win-x64.zip`. The ZIP includes the personal Copilot skill and
project/third-party licenses. Building requires network access to download the
matching Node.js license from `raw.githubusercontent.com/nodejs/node`.
No credentials or history are bundled.

Run the portable executable tests (also builds the package):

```powershell
npm run test:executable
```

These tests copy only the executable into an isolated directory, clear Node
from the child's PATH, compare its full tool catalog, verify errors/write
gating, and exercise Jira/Bitbucket calls against a local HTTP fixture using
test credentials. No real services or user credentials are accessed.

See [portable installation instructions](README.md#portable-windows-executable-and-copilot-skill)
for the destination machine. The executable is unsigned; use your organization's
approved signing process when required.

## Running the server

```bash
node out/mcp/server.js
```

The server communicates over **stdio** (standard MCP transport). It is not meant to be run directly in a terminal during normal use — your MCP client launches it as a subprocess.

## Development

For faster iteration without a build step, use the `dev` script (requires `tsx`):

```bash
npm run dev
```

## Dependencies

### Runtime

| Package | Purpose |
|---|---|
| `@modelcontextprotocol/sdk` | MCP server SDK |
| `zod` | Tool input schema validation |

### devDependencies (build-time only)

| Package | Purpose |
|---|---|
| `typescript` ^5.3.0 | TypeScript compiler (`tsc`) |
| `@types/node` ^20.11.0 | Node.js type definitions |

## Troubleshooting

| Problem | Fix |
|---|---|
| `tsc` errors after `npm run build` | Ensure Node.js 20+ and run `npm ci` again |
| Server exits immediately | Config file missing or invalid — check `~/.devnexus/config.json` |
| MCP client can't connect | Run `devnexus` in a terminal — if it starts, the binary is on PATH. For source builds, use `npm link` or pass the absolute path to `out/mcp/server.js` directly |
