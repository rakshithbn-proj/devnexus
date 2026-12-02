import * as fs from 'fs';
import { z } from 'zod';
import { JiraClient } from '../api/jiraClient';
import { BitbucketClient } from '../api/bitbucketClient';
import { createClients, loadMcpConfig, McpConfig } from '../mcp/mcpAuth';
import { collectTools } from '../extension/toolCatalog';

const definitions = collectTools({} as JiraClient, {} as BitbucketClient, {} as McpConfig);

export function isReadOnly(name: string): boolean {
    return /^devnexus_(jira|bb)_(get|list|search|check|compare|browse)(_|$)/.test(name);
}

export function describeTools(): object[] {
    return definitions.map(tool => ({
        name: tool.name,
        description: tool.description,
        readOnly: isReadOnly(tool.name),
        inputSchema: z.toJSONSchema(tool.schema, { target: 'draft-7' }),
    }));
}

export async function runTool(name: string, input: unknown, allowWrite = false): Promise<string> {
    const definition = definitions.find(tool => tool.name === name);
    if (!definition) { throw new Error(`Unknown DevNexus operation: ${name}`); }
    if (!isReadOnly(name) && !allowWrite) {
        throw new Error('Write operations are disabled. Start the CLI with --allow-write to permit confirmed writes.');
    }
    const args = definition.schema.parse(input);
    let config: McpConfig;
    try {
        config = loadMcpConfig();
    } catch {
        throw new Error('Unable to load DevNexus configuration. Check ~/.devnexus/config.json locally.');
    }
    const redact = (text: string): string => [config.jiraPat, config.bbPat]
        .filter(secret => secret.length > 0)
        .reduce((output, secret) => output.replaceAll(secret, '[REDACTED]'), text);
    try {
        const { jira, bb } = createClients(config);
        const tool = collectTools(jira, bb, config).find(item => item.name === name);
        if (!tool) { throw new Error(`Unknown DevNexus operation: ${name}`); }
        const result = await tool.invoke(args);
        const text = redact(result.content.map(part => part.text || '').join('\n'));
        if (result.isError) { throw new Error(text); }
        return text;
    } catch (error) {
        throw new Error(redact(error instanceof Error ? error.message : 'DevNexus operation failed.'));
    }
}

async function main(): Promise<void> {
    const command = process.argv[2];
    if (command === 'list') {
        process.stdout.write(JSON.stringify({ ok: true, tools: describeTools() }) + '\n');
        return;
    }
    if (command !== 'run') { throw new Error('Expected list or run.'); }
    const request = JSON.parse(fs.readFileSync(0, 'utf8')) as { name: unknown; arguments: unknown };
    if (typeof request.name !== 'string') { throw new Error('Operation name must be a string.'); }
    const text = await runTool(request.name, request.arguments, process.argv.includes('--allow-write'));
    process.stdout.write(JSON.stringify({ ok: true, text }) + '\n');
}

if (require.main === module) {
    main().catch(error => {
        process.stdout.write(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : 'DevNexus operation failed.' }) + '\n');
        process.exitCode = 1;
    });
}