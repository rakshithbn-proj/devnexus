import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { JiraClient } from '../api/jiraClient';
import { BitbucketClient } from '../api/bitbucketClient';
import { McpConfig } from '../mcp/mcpAuth';
import { registerJiraTools } from '../mcp/jiraTools';
import { registerBbTools } from '../mcp/bbTools';

export interface DevNexusTool {
    name: string;
    description: string;
    schema: z.ZodObject<z.ZodRawShape>;
    invoke: (input: Record<string, unknown>) => Promise<{ content: { type: string; text?: string }[]; isError?: boolean }>;
}

export function collectTools(jira: JiraClient, bb: BitbucketClient, config: McpConfig): DevNexusTool[] {
    const tools: DevNexusTool[] = [];
    const registry = {
        tool(name: string, description: string, shape: z.ZodRawShape, invoke: DevNexusTool['invoke']): void {
            tools.push({ name, description, schema: z.object(shape), invoke });
        },
    };
    const server = registry as unknown as McpServer;
    registerJiraTools(server, jira, config);
    registerBbTools(server, bb);
    return tools;
}