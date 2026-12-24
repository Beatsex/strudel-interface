import { resolve } from 'node:path';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { executeOperation } from './execute';
import { OPERATIONS, type OperationSpec, type Param } from './registry';

/** `lane set-step` → `lane_set_step`: MCP tool names allow letters, digits, `_` and `-`. */
export const toolName = (spec: OperationSpec) => spec.name.replace(/[ -]/g, '_');

function schemaFor(param: Param): Record<string, unknown> {
  if (param.type === 'values') {
    return { type: 'object', description: param.description, additionalProperties: { type: ['string', 'number', 'boolean'] } };
  }
  return { type: param.type, description: param.description, ...(param.oneOf ? { enum: [...param.oneOf] } : {}) };
}

/** One tool per Operation, described by the same registry the CLI uses. */
export function toolList() {
  return OPERATIONS.map((spec) => ({
    name: toolName(spec),
    description: `${spec.description}. Returns JSON {ok, summary, code, warnings, error}.`,
    inputSchema: {
      type: 'object' as const,
      properties: {
        file: { type: 'string', description: 'Path of the Strudel Interface project JSON file (relative to the server’s working directory)' },
        ...Object.fromEntries(spec.params.map((p) => [p.name, schemaFor(p)])),
        ...(spec.changes ? { dry_run: { type: 'boolean', description: 'Show the result without writing the file' } } : {}),
        ...(spec.creates ? { force: { type: 'boolean', description: 'Overwrite an existing file' } } : {}),
        ...(spec.name === 'project show' ? { include_project: { type: 'boolean', description: 'Add the whole project document' } } : {}),
      },
      required: ['file', ...spec.params.filter((p) => p.required).map((p) => p.name)],
    },
  }));
}

/** The MCP server: lists the Operations as tools and runs them against project files under `cwd`. */
export function createAgentServer(cwd: string = process.cwd()): Server {
  const server = new Server({ name: 'strudel-interface', version: '0.1.0' }, { capabilities: { tools: {} } });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: toolList() }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const spec = OPERATIONS.find((o) => toolName(o) === request.params.name);
    const text = (body: unknown, isError: boolean) => ({
      content: [{ type: 'text' as const, text: typeof body === 'string' ? body : JSON.stringify(body, null, 2) }],
      isError,
    });
    if (!spec) return text(`Unknown tool ${request.params.name}`, true);
    const { file, dry_run, force, include_project, ...args } = (request.params.arguments ?? {}) as Record<string, unknown>;
    if (typeof file !== 'string' || !file) return text('file is required', true);
    const run = await executeOperation(spec, resolve(cwd, file), args, {
      cwd,
      dryRun: dry_run === true,
      force: force === true,
      includeProject: include_project === true,
    });
    if (run.kind === 'usage') return text(run.message.replace(/--(\w+)/g, '$1'), true);
    return text(run.output, !run.result.ok);
  });

  return server;
}
