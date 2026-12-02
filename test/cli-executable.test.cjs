const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { describeTools } = require('../out/cli/toolRunner');

test('portable executable works without the repository, Node on PATH, or installed dependencies', async context => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'devnexus-portable-test-'));
    try {
        const executable = path.join(home, 'devnexus.exe');
        fs.copyFileSync(path.resolve(__dirname, '..', 'dist', 'devnexus.exe'), executable);
        const env = {
            ...process.env,
            HOME: home,
            USERPROFILE: home,
            PATH: '',
            NODE_PATH: '',
            NODE_OPTIONS: '',
        };
        const run = (args, input = '') => new Promise((resolve, reject) => {
            const child = execFile(executable, args, {
                cwd: home, env, encoding: 'utf8', timeout: 30000, maxBuffer: 2 * 1024 * 1024,
            }, (error, stdout, stderr) => {
                if (error && typeof error.code !== 'number') {
                    reject(error);
                    return;
                }
                resolve({ status: error ? error.code : 0, stdout, stderr });
            });
            child.stdin.end(input);
        });

        await context.test('lists the complete schema catalog without credentials', async () => {
            const result = await run(['list']);
            assert.equal(result.status, 0, result.stderr);
            assert.equal(result.stderr, '');
            assert.deepEqual(JSON.parse(result.stdout), { ok: true, tools: describeTools() });
            assert.equal(fs.existsSync(path.join(home, '.devnexus')), false);
        });

        await context.test('returns structured errors and blocks unapproved writes', async () => {
            const cases = [
                { input: '{', error: /JSON|property name/i },
                { input: JSON.stringify({ name: 'run_shell', arguments: {} }), error: /Unknown DevNexus operation/ },
                { input: JSON.stringify({ name: 'devnexus_jira_get_issue', arguments: {} }), error: /issueKey/ },
                {
                    input: JSON.stringify({ name: 'devnexus_jira_add_comment', arguments: { issueKey: 'PROJ-123', body: 'Ready' } }),
                    error: /Write operations are disabled/,
                },
            ];
            for (const item of cases) {
                const result = await run(['run'], item.input);
                assert.equal(result.status, 1, result.stdout);
                assert.equal(result.stderr, '');
                const response = JSON.parse(result.stdout);
                assert.equal(response.ok, false);
                assert.match(response.error, item.error);
            }
            assert.equal(fs.existsSync(path.join(home, '.devnexus')), false);
        });

        await context.test('executes Jira and Bitbucket requests using only local test credentials', async () => {
            const requests = [];
            const issue = {
                key: 'PROJ-123',
                fields: {
                    summary: 'Portable issue',
                    description: 'Unicode survives: \u00e9 \u4e2d \ud83d\ude80',
                    status: { name: 'Open' },
                    issuetype: { name: 'Task' },
                    labels: [],
                    fixVersions: [],
                    project: { key: 'PROJ' },
                },
            };
            const server = http.createServer((request, response) => {
                let body = '';
                request.setEncoding('utf8');
                request.on('data', chunk => { body += chunk; });
                request.on('end', () => {
                    requests.push({
                        url: request.url, method: request.method,
                        authorization: request.headers.authorization, body,
                    });
                    response.setHeader('Content-Type', 'application/json');
                    if (request.url.startsWith('/rest/api/2/issue/PROJ-123?')) {
                        response.end(JSON.stringify(issue));
                    } else if (request.url === '/rest/api/2/issue/PROJ-123/comment') {
                        response.end(JSON.stringify({ id: '1' }));
                    } else if (request.url.startsWith('/rest/api/1.0/dashboard/pull-requests?')) {
                        response.end(JSON.stringify({ values: [] }));
                    } else {
                        response.statusCode = 403;
                        response.end(JSON.stringify({ errorMessages: ['Denied fixture-jira-token fixture-bb-token'] }));
                    }
                });
            });
            await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
            try {
                const baseUrl = `http://127.0.0.1:${server.address().port}`;
                const configDir = path.join(home, '.devnexus');
                fs.mkdirSync(configDir);
                fs.writeFileSync(path.join(configDir, 'config.json'), JSON.stringify({
                    jira: { url: baseUrl, user: 'fixture-user', pat: 'fixture-jira-token' },
                    bitbucket: { url: baseUrl, project: 'PROJ', repo: 'repo', pat: 'fixture-bb-token' },
                }));

                const read = await run(['run'], JSON.stringify({
                    name: 'devnexus_jira_get_issue', arguments: { issueKey: 'PROJ-123' },
                }));
                assert.equal(read.status, 0, read.stdout);
                assert.equal(read.stderr, '');
                assert.equal(JSON.parse(read.stdout).ok, true);
                assert.ok(JSON.parse(read.stdout).text.includes(issue.fields.description));
                assert.equal(requests[0].authorization, 'Bearer fixture-jira-token');

                const comment = 'Ready: \u00e9 \u4e2d \ud83d\ude80';
                const write = await run(['run', '--allow-write'], JSON.stringify({
                    name: 'devnexus_jira_add_comment', arguments: { issueKey: 'PROJ-123', body: comment },
                }));
                assert.equal(write.status, 0, write.stdout);
                assert.equal(JSON.parse(write.stdout).ok, true);
                assert.equal(requests[1].method, 'POST');
                assert.deepEqual(JSON.parse(requests[1].body), { body: comment });

                const bitbucket = await run(['run'], JSON.stringify({
                    name: 'devnexus_bb_list_prs', arguments: {},
                }));
                assert.equal(bitbucket.status, 0, bitbucket.stdout);
                assert.equal(JSON.parse(bitbucket.stdout).ok, true);
                assert.equal(requests[2].authorization, 'Bearer fixture-bb-token');

                const denied = await run(['run'], JSON.stringify({
                    name: 'devnexus_jira_get_issue', arguments: { issueKey: 'DENIED-1' },
                }));
                assert.equal(denied.status, 1, denied.stdout);
                const failure = JSON.parse(denied.stdout);
                assert.equal(failure.ok, false);
                assert.match(failure.error, /403/);
                assert.match(failure.error, /\[REDACTED\]/);
                assert.ok(!denied.stdout.includes('fixture-jira-token'));
                assert.ok(!denied.stdout.includes('fixture-bb-token'));
                assert.equal(requests.length, 4);
            } finally {
                await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
            }
        });
    } finally {
        fs.rmSync(home, { recursive: true, force: true });
    }
});
