"use client";

import { useState, type FormEvent } from "react";
import { Tabs, Tab } from "@heroui/tabs";
import { Input } from "@heroui/input";
import { Button } from "@heroui/button";
import { Divider } from "@heroui/divider";
import { addToast } from "@heroui/toast";

import { createClient } from "@/utils/supabase/client";

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path
      d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.89c2.28-2.1 3.59-5.2 3.59-8.82Z"
      fill="#4285F4"
    />
    <path
      d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.89-3c-1.08.73-2.46 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.94H1.27v3.1A12 12 0 0 0 12 24Z"
      fill="#34A853"
    />
    <path
      d="M5.28 14.3a7.2 7.2 0 0 1 0-4.6v-3.1H1.27a12 12 0 0 0 0 10.8l4.01-3.1Z"
      fill="#FBBC05"
    />
    <path
      d="M12 4.75c1.76 0 3.35.61 4.6 1.8l3.45-3.45C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.6l4.01 3.1C6.23 6.86 8.88 4.75 12 4.75Z"
      fill="#EA4335"
    />
  </svg>
);

export default function AuthForm({ next = "/panel" }: { next?: string }) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const supabase = createClient();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
          },
        });

        if (error) throw error;
        addToast({
          title: "Revisa tu correo",
          description: "Te enviamos un enlace para confirmar tu cuenta.",
          color: "success",
        });
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) throw error;
        addToast({
          title: "Sesión iniciada",
          description: "Bienvenido de vuelta.",
          color: "success",
        });
        window.location.href = next;
      }
    } catch (err) {
      addToast({
        title: "Error",
        description: err instanceof Error ? err.message : "Algo salió mal.",
        color: "danger",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setGoogleLoading(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
      },
    });

    if (error) {
      addToast({ title: "Error", description: error.message, color: "danger" });
      setGoogleLoading(false);
    }
  };

  return (
    <div className="w-full max-w-sm rounded-large border border-white/10 bg-black/40 p-6 backdrop-blur-md">
      <Tabs
        fullWidth
        selectedKey={mode}
        onSelectionChange={(key) => setMode(key as "signin" | "signup")}
      >
        <Tab key="signin" title="Iniciar sesión" />
        <Tab key="signup" title="Crear cuenta" />
      </Tabs>

      <form className="mt-4 flex flex-col gap-4" onSubmit={handleSubmit}>
        <Input
          isRequired
          label="Correo electrónico"
          name="email"
          type="email"
          value={email}
          variant="bordered"
          onValueChange={setEmail}
        />
        <Input
          isRequired
          label="Contraseña"
          name="password"
          type="password"
          value={password}
          variant="bordered"
          onValueChange={setPassword}
        />
        <Button color="primary" isLoading={loading} type="submit">
          {mode === "signup" ? "Crear cuenta" : "Iniciar sesión"}
        </Button>
      </form>

      <div className="my-4 flex items-center gap-3">
        <Divider className="flex-1" />
        <span className="text-tiny text-default-400">o</span>
        <Divider className="flex-1" />
      </div>

      <Button
        fullWidth
        isLoading={googleLoading}
        startContent={!googleLoading && <GoogleIcon />}
        variant="bordered"
        onPress={handleGoogle}
      >
        Continuar con Google
      </Button>
    </div>
  );
}
