# Installing opstoolkit-mcp (instructions for AI agents such as Cline)

opstoolkit-mcp is a local stdio MCP server. It exposes 12 tools that run the published OpsToolkit Actors on Apify (business leads, company contacts, email validation, website to markdown, OCR, SEO audit, tech stack detection, domain rank, SEC EDGAR data, price monitoring and more). Every run is billed to the user's own Apify account.

## Prerequisites

1. Node.js 20 or newer. Check with `node --version`. If it is older than v20, ask the user to install a current LTS from https://nodejs.org.
2. `npx` (ships with Node.js) and internet access to github.com and api.apify.com.
3. An Apify API token. Ask the user for it. Never invent one and never print it back in chat.
   - Sign in or sign up (free) at https://console.apify.com.
   - Open https://console.apify.com/settings/integrations and copy the **Personal API token**.

No clone and no build step are needed. `npx` downloads the server from GitHub and builds it on first start (the first start can take 30 to 60 seconds).

## Configure Cline

Open Cline's MCP settings file (`cline_mcp_settings.json`, reachable from the MCP Servers icon, then "Configure MCP Servers") and add this entry under `mcpServers`. Replace `YOUR_APIFY_TOKEN` with the token from the user.

```json
{
  "mcpServers": {
    "opstoolkit": {
      "command": "npx",
      "args": ["-y", "github:eliosaliba166-bit/opstoolkit-mcp"],
      "env": {
        "APIFY_TOKEN": "YOUR_APIFY_TOKEN",
        "OPSTOOLKIT_MAX_COST_USD": "1"
      },
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

On Windows, if Cline cannot launch `npx` directly, use `"command": "cmd"` with `"args": ["/c", "npx", "-y", "github:eliosaliba166-bit/opstoolkit-mcp"]`.

## Environment variables

| Variable | Required | Meaning |
|---|---|---|
| `APIFY_TOKEN` | Yes | The user's Apify API token. Without it every tool call returns an error that says the token is not set. |
| `OPSTOOLKIT_MAX_COST_USD` | No | Hard spending cap in USD for a single tool run (passed to Apify as `maxTotalChargeUsd`). Recommended: `1`. Set `0` to disable the cap. |

## Verify the installation

1. After saving the config, confirm the `opstoolkit` server shows as connected (green) in Cline's MCP Servers panel and lists 12 tools, including `local_business_leads`, `company_contact_finder`, `email_syntax_mx_validator`, `website_to_markdown_rag` and `domain_rank_lookup`.
2. Run a cheap test call, for example `email_syntax_mx_validator` with `{"emails": ["test@example.com"]}`. It costs a fraction of a cent and returns a verdict (valid, risky, invalid or unknown) per address.
3. If the call returns "Apify rejected the token", the token is wrong or expired: ask the user to copy a fresh one from https://console.apify.com/settings/integrations.

## Troubleshooting

- `npx` fails with `ENOENT` or "git not found": installing from `github:` needs Git on PATH. Ask the user to install Git, or clone `https://github.com/eliosaliba166-bit/opstoolkit-mcp`, run `npm install && npm run build`, and use `"command": "node"` with `"args": ["/absolute/path/to/opstoolkit-mcp/dist/index.js"]`.
- Server shows as disconnected right after adding it: wait for the first-run build to finish, then restart the server from the MCP Servers panel.
- Each tool description states its price per run. Show the price to the user before running anything large.
