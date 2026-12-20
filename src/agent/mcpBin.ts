// stdout is the MCP channel: anything Strudel logs while loading must go to stderr instead.
const toStderr = (...parts: unknown[]) => process.stderr.write(`${parts.map(String).join(' ')}\n`);
console.log = toStderr;
console.info = toStderr;
console.warn = toStderr;

const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js');
const { createAgentServer } = await import('./mcp');

await createAgentServer(process.env.INIT_CWD ?? process.cwd()).connect(new StdioServerTransport());
