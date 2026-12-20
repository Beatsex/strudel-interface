// Strudel logs to the console while loading ("@strudel/pattern loaded", "not in browser?").
// stdout carries the JSON result alone, so everything logged goes to stderr; the CLI loads afterwards.
const toStderr = (...parts: unknown[]) => process.stderr.write(`${parts.map(String).join(' ')}\n`);
console.log = toStderr;
console.info = toStderr;
console.warn = toStderr;

const { runCli } = await import('./cli');

process.exitCode = await runCli(process.argv.slice(2), {
  out: (text) => process.stdout.write(`${text}\n`),
  err: (text) => process.stderr.write(`${text}\n`),
  // npm runs scripts from the package root; INIT_CWD is where the user typed the command
  cwd: process.env.INIT_CWD ?? process.cwd(),
});
// The audio stand-in used by `render` keeps native handles open, so end the process explicitly
process.exit(process.exitCode);
