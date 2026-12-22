export interface Session {
  sessionMarker?: string;
  sessionKey?: string;
  user: { id: string; name: string };
  expires: number;
  calls: number[];
  activeAnalysis?: AbortController;
}
