const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { build } = require('esbuild');

async function main() {
    const [major, minor] = process.versions.node.split('.').map(Number);
    if (process.platform !== 'win32' || process.arch !== 'x64') {
        throw new Error('Build the portable Windows x64 executable on Windows x64.');
    }
    if (major < 25 || (major === 25 && minor < 5)) {
        throw new Error('Packaging requires Node.js 25.5+ for --build-sea. Other builds still support Node.js 20+.');
    }

    const root = path.resolve(__dirname, '..');
    const dist = path.join(root, 'dist');
    const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'devnexus-package-'));
    try {
        const portable = path.join(temporary, 'devnexus');
        fs.mkdirSync(portable);
        const bundle = path.join(temporary, 'toolRunner.cjs');
        await build({
            entryPoints: [path.join(root, 'out', 'cli', 'toolRunner.js')],
            outfile: bundle,
            bundle: true,
            platform: 'node',
            format: 'cjs',
            target: 'node20',
            sourcemap: false,
        });

        const executable = path.join(portable, 'devnexus.exe');
        const config = path.join(temporary, 'sea-config.json');
        fs.writeFileSync(config, JSON.stringify({
            main: bundle,
            output: executable,
            disableExperimentalSEAWarning: true,
        }));
        execFileSync(process.execPath, ['--build-sea', config], { stdio: 'inherit' });

        const nodeLicenseUrl = `https://raw.githubusercontent.com/nodejs/node/${process.version}/LICENSE`;
        const response = await fetch(nodeLicenseUrl, { signal: AbortSignal.timeout(30000) });
        if (!response.ok) {
            throw new Error(`Unable to download the Node.js license: ${response.status} ${nodeLicenseUrl}`);
        }
        const nodeLicense = await response.text();
        const zodRoot = path.dirname(require.resolve('zod/package.json'));
        const zodLicense = fs.readFileSync(path.join(zodRoot, 'LICENSE'), 'utf8');
        fs.copyFileSync(path.join(root, 'LICENSE'), path.join(portable, 'LICENSE.txt'));
        fs.copyFileSync(path.join(root, 'README.md'), path.join(portable, 'README.md'));
        fs.writeFileSync(path.join(portable, 'THIRD-PARTY-NOTICES.txt'),
            `Node.js ${process.version}\n${nodeLicense}\n\nZod\n${zodLicense}`);
        const skill = path.join(portable, 'skills', 'devnexus');
        fs.mkdirSync(skill, { recursive: true });
        fs.copyFileSync(path.join(root, 'skills', 'devnexus', 'SKILL.md'), path.join(skill, 'SKILL.md'));

        fs.mkdirSync(dist, { recursive: true });
        const archive = path.join(dist, 'devnexus-win-x64.zip');
        execFileSync('powershell.exe', [
            '-NoProfile', '-NonInteractive', '-Command',
            'Compress-Archive -LiteralPath $env:DEVNEXUS_PACKAGE_DIR -DestinationPath $env:DEVNEXUS_PACKAGE_ZIP -Force -ErrorAction Stop',
        ], {
            stdio: 'inherit',
            env: { ...process.env, DEVNEXUS_PACKAGE_DIR: portable, DEVNEXUS_PACKAGE_ZIP: archive },
        });
        fs.copyFileSync(executable, path.join(dist, 'devnexus.exe'));
        console.log(`Portable executable: ${path.join(dist, 'devnexus.exe')}`);
        console.log(`Distribution (includes skill and licenses): ${archive}`);
    } finally {
        fs.rmSync(temporary, { recursive: true, force: true });
    }
}

main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
