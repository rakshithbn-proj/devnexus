# DevNexus for Copilot

Jira Server and Bitbucket Server tools for VS Code Copilot Chat, without an MCP server.

Install the VSIX using **Extensions: Install from VSIX**. VS Code 1.146 or later is required.

Configure `~/.devnexus/config.json` with the same Jira and Bitbucket settings used by DevNexus. The extension creates a template at that path if it does not exist when a tool is first run. Both services must be configured. Protect this file: it contains personal access tokens in plain text. Do not paste tokens into chat.

In Copilot Chat, select Agent mode. Run **Chat: Open Customizations**, select **Tools**, and enable **DevNexus for Copilot** for the intended session. Older Local sessions use the **Configure Tools** picker instead. Ask, for example, "Get issue PROJ-123" or "List open pull requests". Copilot can select the appropriate tool; VS Code may ask for confirmation before running it. Review write actions carefully.

If the extension's tools are missing, run **Developer: Reload Window**, then **DevNexus: Show Tool Status**. This command activates the extension and reports how many tools VS Code exposes, without reading credentials or contacting Jira or Bitbucket. A result of **85/85** confirms registration, not that the tools are enabled in your chat. If the command is missing, verify the extension is enabled in the same window and profile as your chat. Organization policies still apply.

Jira issue retrieval explicitly requests all accessible fields. Results include the complete description near the top and an **All Fields (JSON)** section preserving field IDs, display names, nested values, and empty fields. If Jira omits the description, the result says **not returned by Jira** rather than treating it as empty.

Jira permissions still apply. Comments and worklogs embedded in an issue can be paginated by Jira; the JSON preserves the returned page and its pagination metadata, not necessarily every entry.

The extension requires access to your Jira and Bitbucket servers, and your organization must allow the extension, Copilot tools, and sharing the returned data with your AI provider. No MCP server is started.