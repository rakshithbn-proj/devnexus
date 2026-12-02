const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const test = require('node:test');
const { describeTools, isReadOnly, runTool } = require('../out/cli/toolRunner');

test('CLI exposes all 85 validated DevNexus operations', () => {
    const tools = describeTools();
    assert.equal(tools.length, 85);
    assert.equal(new Set(tools.map(tool => tool.name)).size, 85);
    assert.equal(tools.find(tool => tool.name === 'devnexus_jira_get_issue').readOnly, true);
    assert.equal(tools.find(tool => tool.name === 'devnexus_bb_merge_pr').readOnly, false);
    assert.ok(tools.every(tool => tool.inputSchema.type === 'object'));
    assert.equal(isReadOnly('devnexus_jira_clone_issue'), false);
    assert.equal(isReadOnly('devnexus_jira_search'), true);
});

test('CLI rejects unknown names, writes, and invalid input before loading credentials', async () => {
    await assert.rejects(runTool('run_shell', {}), /Unknown DevNexus operation/);
    await assert.rejects(runTool('devnexus_bb_merge_pr', { prId: 42 }), /Write operations are disabled/);
    await assert.rejects(runTool('devnexus_jira_get_issue', {}), /issueKey/);
});

test('CLI lists metadata as JSON without requiring credentials or starting MCP', () => {
    const result = spawnSync(process.execPath, [path.resolve('out/cli/toolRunner.js'), 'list'], {
        encoding: 'utf8',
        timeout: 10000,
    });
    assert.equal(result.status, 0, result.stderr);
    const response = JSON.parse(result.stdout);
    assert.equal(response.ok, true);
    assert.equal(response.tools.length, 85);
    assert.equal(result.stderr, '');
});