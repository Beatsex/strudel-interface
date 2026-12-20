import type { ProjectDocument } from '../../types/project';

/** Something an Operation could have meant when a name did not single one thing out. */
export interface Candidate {
  id: string;
  name: string;
}

/** What every Operation returns, the same through the CLI and over MCP. */
export interface OperationResult {
  ok: boolean;
  /** Readable outcome, e.g. "Added track Bass (synth, orbit 3)". */
  summary: string;
  /** Compiled Strudel code of the affected Track, or of the whole Project. */
  code?: string;
  /** Problems that did not stop the Operation, such as mini-notation the parser rejects. */
  warnings: string[];
  error?: { message: string; candidates?: Candidate[] };
  /** Structured extras an Operation may add, such as the files a render wrote and its measurements. */
  data?: Record<string, unknown>;
}

/** An Operation that changes the Project: the new Project (the old one when it failed) and the result. */
export interface Applied {
  project: ProjectDocument;
  result: OperationResult;
}

export const okResult = (summary: string, extra: Partial<OperationResult> = {}): OperationResult => ({
  ok: true,
  summary,
  warnings: [],
  ...extra,
});

export const failResult = (message: string, candidates?: Candidate[]): OperationResult => ({
  ok: false,
  summary: message,
  warnings: [],
  error: candidates ? { message, candidates } : { message },
});
