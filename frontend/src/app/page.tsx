"use client";

import {
  useEffect,
} from "react";

import {
  useRouter,
} from "next/navigation";


export default function Home() {
  const router =
    useRouter();

  useEffect(() => {
    router.replace(
      "/landing",
    );
  }, [
    router,
  ]);

  return (
    <main className="flex min-h-screen items-center justify-center">
      <p
        role="status"
        className="text-sm text-brand-text"
      >
        Loading...
      </p>
    </main>
  );
}