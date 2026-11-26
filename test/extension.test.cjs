const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

test('bundled extension registers and invokes DevNexus tools without MCP', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'devnexus-extension-'));
    const previousHome = process.env.HOME;
    const previousProfile = process.env.USERPROFILE;
    const previousFetch = global.fetch;
    const originalLoad = Module._load;
    const registered = new Map();
    const commands = new Map();
    const messages = [];
    const requests = [];

    class MarkdownString {
        constructor() { this.value = ''; }
        appendText(text) { this.value += text; return this; }
        appendCodeblock(text) { this.value += text; return this; }
    }
    class LanguageModelTextPart {
        constructor(value) { this.value = value; }
    }
    class LanguageModelToolResult {
        constructor(content) { this.content = content; }
    }
    class CancellationError extends Error {}
    const vscode = {
        MarkdownString, LanguageModelTextPart, LanguageModelToolResult, CancellationError,
        lm: {
            registerTool(name, tool) { registered.set(name, tool); return { dispose() {} }; },
            get tools() { return [...registered.keys()].map(name => ({ name })); },
        },
        commands: { registerCommand(name, handler) { commands.set(name, handler); return { dispose() {} }; } },
        window: { showInformationMessage(message) { messages.push(message); return Promise.resolve(); } },
    };

    try {
        process.env.HOME = home;
        process.env.USERPROFILE = home;
        Module._load = function(request, parent, isMain) {
            return request === 'vscode' ? vscode : originalLoad.call(this, request, parent, isMain);
        };
        const extension = require('../extension/dist/extension.js');
        Module._load = originalLoad;
        const context = { subscriptions: [] };
        extension.activate(context);

        const manifest = require('../extension/package.json');
        const names = manifest.contributes.languageModelTools.map(tool => tool.name);
        assert.equal(names.length, 85);
        assert.equal(new Set(names).size, names.length);
        assert.deepEqual([...registered.keys()].sort(), names.sort());
        assert.equal(context.subscriptions.length, names.length + 1);
        assert.ok(manifest.contributes.commands.some(command => command.command === 'devnexus.showToolStatus'));
        assert.deepEqual(commands.get('devnexus.showToolStatus')(), { registered: 85, available: 85 });
        assert.match(messages[0], /85\/85 DevNexus tools/);
        assert.equal(fs.existsSync(path.join(home, '.devnexus')), false);

        const configDir = path.join(home, '.devnexus');
        fs.mkdirSync(configDir);
        fs.writeFileSync(path.join(configDir, 'config.json'), JSON.stringify({
            jira: { url: 'https://jira.example.test', user: 'user', pat: 'jira-token' },
            bitbucket: { url: 'https://bb.example.test', project: 'PROJ', repo: 'repo', pat: 'bb-token' },
        }));
        const jiraIssue = {
            key: 'PROJ-123',
            names: { customfield_12345: 'Acceptance Criteria', customfield_67890: 'Options' },
            fields: {
                summary: 'Example issue', status: { name: 'Open' },
                issuetype: { name: 'Task' }, labels: [], fixVersions: [],
                project: { key: 'PROJ', name: 'Example project' },
                description: 'The login request fails.\n\nSteps to reproduce:\n1. Sign in.\n2. Refresh the token.',
                customfield_12345: 'Preserve every line of the description.',
                customfield_67890: { value: 'Parent', child: { value: 'Nested choice' } },
                customfield_10000: [{ name: 'Named option', extra: { enabled: false } }],
                customfield_10001: null,
                customfield_10002: [],
                customfield_10003: 0,
                customfield_10004: false,
                comment: { total: 1, comments: [{ body: 'Full comment content' }] },
                worklog: { total: 1, worklogs: [{ timeSpentSeconds: 3600, comment: 'Investigation' }] },
                lastViewed: '2026-11-26T10:00:00.000+0000',
                progress: { progress: 3600, total: 7200, percent: 50 },
            },
        };
        global.fetch = async (url, options) => {
            requests.push({ url, options });
            if (url.includes('/dashboard/pull-requests')) {
                return { ok: true, json: async () => ({ values: [] }) };
            }
            if (url.endsWith('/comment')) {
                return { ok: true, status: 201, json: async () => ({ id: '1' }) };
            }
            return { ok: true, status: 200, json: async () => jiraIssue };
        };
        const token = { isCancellationRequested: false };
        const issue = registered.get('devnexus_jira_get_issue');
        const confirmation = issue.prepareInvocation({ input: { issueKey: 'PROJ-123' } });
        assert.match(confirmation.confirmationMessages.message.value, /PROJ-123/);
        const issueResult = await issue.invoke({ input: { issueKey: 'PROJ-123' } }, token);
        assert.match(issueResult.content[0].value, /Example issue/);
        assert.ok(issueResult.content[0].value.includes(`Description:\n${jiraIssue.fields.description}`));
        assert.match(requests[0].url, /\/rest\/api\/2\/issue\/PROJ-123/);
        const issueUrl = new URL(requests[0].url);
        assert.equal(issueUrl.searchParams.get('fields'), '*all');
        assert.ok(issueUrl.searchParams.get('expand').split(',').includes('names'));
        const allFields = issueResult.content[0].value.match(/All Fields \(JSON\):\n```json\n([\s\S]*)\n```/);
        assert.ok(allFields, 'The tool must include a lossless copy of all returned fields');
        assert.deepEqual(JSON.parse(allFields[1]), { names: jiraIssue.names, fields: jiraIssue.fields });
        assert.equal(requests[0].options.headers.Authorization, 'Bearer jira-token');

        const pullRequests = await registered.get('devnexus_bb_list_prs').invoke({ input: {} }, token);
        assert.match(pullRequests.content[0].value, /No pull requests found/);
        assert.match(requests[1].url, /dashboard\/pull-requests/);
        assert.equal(requests[1].options.headers.Authorization, 'Bearer bb-token');

        const comment = registered.get('devnexus_jira_add_comment');
        const commentResult = await comment.invoke({ input: { issueKey: 'PROJ-123', body: 'Ready' } }, token);
        assert.match(commentResult.content[0].value, /Comment added/);
        assert.equal(requests[2].options.method, 'POST');
        assert.deepEqual(JSON.parse(requests[2].options.body), { body: 'Ready' });
        await assert.rejects(issue.invoke({ input: {} }, token));
        await assert.rejects(issue.invoke({ input: { issueKey: 'PROJ-123' } }, { isCancellationRequested: true }), CancellationError);
        assert.equal(requests.length, 3);
    } finally {
        Module._load = originalLoad;
        global.fetch = previousFetch;
        if (previousHome === undefined) { delete process.env.HOME; } else { process.env.HOME = previousHome; }
        if (previousProfile === undefined) { delete process.env.USERPROFILE; } else { process.env.USERPROFILE = previousProfile; }
        fs.rmSync(home, { recursive: true, force: true });
    }
});

test('Jira issue tool preserves all fields across description formats', async context => {
    const { collectTools } = require('../out/extension/toolCatalog.js');
    const variants = [
        { name: 'long multiline description', description: 'Detailed reproduction steps.\n\nExpected and actual results.\n'.repeat(500) },
        { name: 'structured description', description: {
            type: 'doc', version: 1,
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Complete rich-text description' }] }],
        } },
        { name: 'empty description', description: '' },
        { name: 'null description', description: null },
        { name: 'missing description' },
        { name: 'optional fields omitted', description: 'Description without labels or fix versions.', omitOptionalFields: true },
    ];
    for (const variant of variants) {
        await context.test(variant.name, async () => {
            const fields = {
                summary: 'Example issue', status: { name: 'Open' },
                issuetype: { name: 'Task' }, labels: [], fixVersions: [],
                customfield_12345: { value: 'Parent', child: { value: 'Nested choice' } },
            };
            if ('description' in variant) { fields.description = variant.description; }
            if (variant.omitOptionalFields) { delete fields.labels; delete fields.fixVersions; }
            const jira = {
                getIssue: async () => ({ key: 'PROJ-123', fields }),
                getBrowseUrl: () => 'https://jira.example.test/browse/PROJ-123',
            };
            const tool = collectTools(jira, {}, {}).find(item => item.name === 'devnexus_jira_get_issue');
            const result = await tool.invoke({ issueKey: 'PROJ-123' });
            const text = result.content[0].text;
            const allFields = text.match(/All Fields \(JSON\):\n```json\n([\s\S]*)\n```/);
            assert.ok(allFields);
            assert.deepEqual(JSON.parse(allFields[1]), { names: {}, fields });
            const expectedDescription = !('description' in variant) ? '(not returned by Jira)'
                : variant.description === null || variant.description === '' ? '(none)'
                : typeof variant.description === 'string' ? variant.description
                : JSON.stringify(variant.description, null, 2);
            assert.ok(text.includes(`Description:\n${expectedDescription}`));
        });
    }
});