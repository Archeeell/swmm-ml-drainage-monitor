import { z } from "zod";

export const FirebaseWebConfigSchema = z.object({
  apiKey: z.string().min(1),
  authDomain: z.string().min(1),
  projectId: z.string().min(1),
  storageBucket: z.string().min(1),
  messagingSenderId: z.string().min(1),
  appId: z.string().min(1),
});

export type FirebaseWebConfig = z.infer<typeof FirebaseWebConfigSchema>;

export interface FirebaseEnv {
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
}

/**
 * Read the public Firebase web config from Vite env vars.
 *
 * Returns `null` when any value is missing so the data source can report a
 * readable error instead of crashing during module evaluation.
 */
export function readFirebaseConfig(
  env: FirebaseEnv = import.meta.env,
): FirebaseWebConfig | null {
  const parsed = FirebaseWebConfigSchema.safeParse({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  });
  return parsed.success ? parsed.data : null;
}

export const DEFAULT_API_BASE_URL = "http://localhost:8000/api/v1";

export function readApiBaseUrl(raw?: string): string {
  const value = (raw ?? DEFAULT_API_BASE_URL).trim();
  return value.replace(/\/+$/, "");
}
