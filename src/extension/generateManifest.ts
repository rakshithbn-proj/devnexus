import * as fs from 'fs';
import * as path from 'path';
import { z } from 'zod';
import { JiraClient } from '../api/jiraClient';
import { BitbucketClient } from '../api/bitbucketClient';
import { McpConfig } from '../mcp/mcpAuth';
import { collectTools } from './toolCatalog';

const manifestPath = path.resolve('extension/package.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const tools = collectTools({} as JiraClient, {} as BitbucketClient, {} as McpConfig);

manifest.activationEvents = tools.map(tool => `onLanguageModelTool:${tool.name}`);
manifest.contributes.languageModelTools = tools.map(tool => {
    const service = tool.name.startsWith('devnexus_jira_') ? 'Jira' : 'Bitbucket';
    const action = tool.name.replace(/^devnexus_(jira|bb)_/, '').replace(/_/g, ' ');
    return {
        name: tool.name,
        displayName: `DevNexus: ${service} ${action}`,
        modelDescription: `${service} Server: ${tool.description}`,
        userDescription: tool.description,
        toolReferenceName: tool.name,
        canBeReferencedInPrompt: true,
        inputSchema: z.toJSONSchema(tool.schema, { target: 'draft-7' }),
    };
});

fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');