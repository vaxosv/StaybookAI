export interface FirebaseWebConfig {
  projectId: string;
  apiKey: string;
  authDomain: string;
  appId?: string;
}
export interface Subscription {
  plan: string;
  status: 'active' | 'past_due' | 'canceled' | 'expired';
  periodEnd: number | null;
}
export interface EmailState {
  email: string | null;
  emailVerified: boolean;
}
export interface EmailActionResult extends EmailState {
  linkSent: boolean;
}
export interface Session {
  firebase: FirebaseWebConfig | null;
  subscription: Subscription | null;
  preview: boolean;
  paypal: { clientId: string; mode: 'sandbox' | 'live'; amount: string; currency: string } | null;
  name: string | null;
  sessionMarker: string | null;
  email: string | null;
  emailVerified: boolean;
  emailVerificationAvailable: boolean;
}
