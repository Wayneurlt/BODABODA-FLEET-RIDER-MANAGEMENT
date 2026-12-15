/**
 * embedded-postgres ships ESM-only typings that the API's CommonJS "Node" module resolution
 * cannot see; Node 22 loads it fine through require(esm). This is the slice we use.
 */
export interface EmbeddedPg {
  initialise(): Promise<void>;
  start(): Promise<void>;
  stop(): Promise<void>;
  createDatabase(name: string): Promise<void>;
}

export interface EmbeddedPgOptions {
  databaseDir: string;
  user: string;
  password: string;
  port: number;
  persistent: boolean;
  initdbFlags?: string[];
  onLog?: (message: unknown) => void;
}

export function createEmbeddedPg(opts: EmbeddedPgOptions): EmbeddedPg {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('embedded-postgres') as { default?: new (o: EmbeddedPgOptions) => EmbeddedPg } & (new (o: EmbeddedPgOptions) => EmbeddedPg);
  const Ctor = mod.default ?? mod;
  return new Ctor(opts);
}
