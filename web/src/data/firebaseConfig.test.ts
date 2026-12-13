import { describe, expect, it } from "vitest";
import {
  DEFAULT_API_BASE_URL,
  readApiBaseUrl,
  readFirebaseConfig,
} from "@/data/firebaseConfig";

const COMPLETE_ENV = {
  VITE_FIREBASE_API_KEY: "key",
  VITE_FIREBASE_AUTH_DOMAIN: "test.firebaseapp.com",
  VITE_FIREBASE_PROJECT_ID: "test-project",
  VITE_FIREBASE_STORAGE_BUCKET: "test-project.appspot.com",
  VITE_FIREBASE_MESSAGING_SENDER_ID: "1",
  VITE_FIREBASE_APP_ID: "app-id",
};

describe("readFirebaseConfig", () => {
  it("reads a complete public config", () => {
    expect(readFirebaseConfig(COMPLETE_ENV)).toEqual({
      apiKey: "key",
      authDomain: "test.firebaseapp.com",
      projectId: "test-project",
      storageBucket: "test-project.appspot.com",
      messagingSenderId: "1",
      appId: "app-id",
    });
  });

  it("returns null when a value is missing", () => {
    expect(
      readFirebaseConfig({ ...COMPLETE_ENV, VITE_FIREBASE_APP_ID: "" }),
    ).toBeNull();
    expect(readFirebaseConfig({})).toBeNull();
  });
});

describe("readApiBaseUrl", () => {
  it("defaults to the local API and strips trailing slashes", () => {
    expect(readApiBaseUrl(undefined)).toBe(DEFAULT_API_BASE_URL);
    expect(readApiBaseUrl("  https://api.example.com/api/v1/  ")).toBe(
      "https://api.example.com/api/v1",
    );
  });
});
