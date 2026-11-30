"use client";

import { SessionProvider } from "next-auth/react";
import { SessionActivityRenewal } from "@/components/SessionActivityRenewal";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider refetchOnWindowFocus>
      <SessionActivityRenewal />
      {children}
    </SessionProvider>
  );
}
