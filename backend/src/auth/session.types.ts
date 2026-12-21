interface ConnectionInfo {
  id: string;
  model: string;
}

interface LocalConnection extends ConnectionInfo {
  provider: 'local';
}

export interface OpenRouterConnection extends ConnectionInfo {
  provider: 'openrouter';
  key: string;
}

export type LiveConnection = OpenRouterConnection;
export type Connection = LocalConnection | LiveConnection;

export interface Attempt {
  state: string;
  provider: LiveConnection['provider'];
  nonce: string;
  verifier: string;
  redirect: string;
  expires: number;
}

export interface Session {
  sessionKey?: string;
  user: { id: string; name: string };
  connection?: Connection;
  pending?: Attempt;
  expires: number;
  calls: number[];
  activeAnalysis?: AbortController;
}
