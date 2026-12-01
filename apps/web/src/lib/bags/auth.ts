"use client";
import { getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirebaseConfig } from "@/lib/firebase/config";

/** A separate sign-in from /app, so inviting someone here opens nothing else on the site. */
export function getBagAuth() {
  const config = getFirebaseConfig();
  if (!config) return null;
  return getAuth(getApps().find((app) => app.name === "bags") ?? initializeApp(config, "bags"));
}
