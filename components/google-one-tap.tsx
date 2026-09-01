"use client";

import { useRef } from "react";
import Script from "next/script";

import { createClient } from "@/utils/supabase/client";

declare global {
  interface Window {
    google: any;
  }
}

async function generateNonce(): Promise<[string, string]> {
  const raw = Array.from(crypto.getRandomValues(new Uint8Array(32)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const hashBuffer = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(raw),
  );
  const hashed = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return [raw, hashed];
}

export default function GoogleOneTap({ next = "/panel" }: { next?: string }) {
  const started = useRef(false);
  const supabase = createClient();
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

  if (!clientId) return null;

  const handleReady = async () => {
    if (started.current) return;
    started.current = true;

    const { data } = await supabase.auth.getSession();

    if (data.session) return;

    const [nonce, hashedNonce] = await generateNonce();

    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: async (response: { credential: string }) => {
        const { error } = await supabase.auth.signInWithIdToken({
          provider: "google",
          token: response.credential,
          nonce,
        });

        if (!error) window.location.href = next;
      },
      nonce: hashedNonce,
      use_fedcm_for_prompt: true,
    });

    window.google.accounts.id.prompt();
  };

  return (
    <Script
      src="https://accounts.google.com/gsi/client"
      strategy="afterInteractive"
      onReady={() => {
        void handleReady();
      }}
    />
  );
}
