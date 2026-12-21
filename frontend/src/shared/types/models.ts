export type Provider = 'local' | 'openrouter';
export interface FirebaseWebConfig {
  projectId: string;
  apiKey: string;
  authDomain: string;
  appId?: string;
}
export interface Session {
  firebase: FirebaseWebConfig | null;
  subscription: {
    plan: string;
    status: 'active' | 'past_due' | 'canceled' | 'expired';
    periodEnd: number | null;
  } | null;
  preview: boolean;
  openRouterModel: string;
  name: string | null;
  connection: { id: string; provider: Provider; model: string; manage: string | null } | null;
}
