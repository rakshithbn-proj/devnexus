import * as vscode from 'vscode';
import { JiraClient } from '../api/jiraClient';
import { BitbucketClient } from '../api/bitbucketClient';
import { createClients, loadMcpConfig, McpConfig } from '../mcp/mcpAuth';
import { collectTools, DevNexusTool } from './toolCatalog';

export function activate(context: vscode.ExtensionContext): void {
    const definitions = collectTools({} as JiraClient, {} as BitbucketClient, {} as McpConfig);
    for (const definition of definitions) {
        context.subscriptions.push(vscode.lm.registerTool(definition.name, new CopilotTool(definition)));
    }
    context.subscriptions.push(vscode.commands.registerCommand('devnexus.showToolStatus', () => {
        const names = new Set(definitions.map(definition => definition.name));
        const available = vscode.lm.tools.filter(tool => names.has(tool.name)).length;
        const status = { registered: definitions.length, available };
        void vscode.window.showInformationMessage(
            `DevNexus is active. VS Code exposes ${available}/${definitions.length} DevNexus tools. ` +
            'Enable DevNexus in Chat: Open Customizations > Tools for your Copilot session.'
        );
        return status;
    }));
}

class CopilotTool implements vscode.LanguageModelTool<Record<string, unknown>> {
    constructor(private readonly definition: DevNexusTool) {}

    prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<Record<string, unknown>>): vscode.PreparedToolInvocation {
        const message = new vscode.MarkdownString();
        message.appendText(this.definition.description);
        message.appendCodeblock(JSON.stringify(options.input, null, 2), 'json');
        return {
            invocationMessage: `Running ${this.definition.name}`,
            confirmationMessages: { title: `Run ${this.definition.name}?`, message },
        };
    }

    async invoke(options: vscode.LanguageModelToolInvocationOptions<Record<string, unknown>>, token: vscode.CancellationToken): Promise<vscode.LanguageModelToolResult> {
        const input = this.definition.schema.parse(options.input);
        if (token.isCancellationRequested) { throw new vscode.CancellationError(); }
        const config = loadMcpConfig();
        const { jira, bb } = createClients(config);
        const tool = collectTools(jira, bb, config).find(item => item.name === this.definition.name);
        if (!tool) { throw new Error(`DevNexus tool not found: ${this.definition.name}`); }
        const result = await tool.invoke(input);
        const text = result.content.map(part => part.text || '').join('\n');
        if (result.isError) { throw new Error(text); }
        return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(text)]);
    }
}