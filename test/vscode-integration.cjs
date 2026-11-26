const assert = require('node:assert/strict');
const vscode = require('vscode');

exports.run = async function() {
    const extension = vscode.extensions.getExtension('devnexus.devnexus-copilot');
    assert.ok(extension, 'Extension must be discovered');
    await extension.activate();
    const tools = vscode.lm.tools.filter(tool => tool.name.startsWith('devnexus_'));
    assert.equal(tools.length, 85);
    assert.ok(tools.some(tool => tool.name === 'devnexus_jira_get_issue'));
    assert.ok(tools.some(tool => tool.name === 'devnexus_bb_list_prs'));
    const status = await vscode.commands.executeCommand('devnexus.showToolStatus');
    assert.deepEqual(status, { registered: 85, available: 85 });
    console.log('VS Code extension host registered 85 DevNexus tools');
};