"use client";

import PageLoader from "@/components/common/PageLoader";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "next/navigation";
import { ReactNode, useEffect } from "react";

/**
 * Redirects authenticated users away from auth pages (e.g. /login) to the dashboard.
 */
export default function GuestRouteGuard({ children }: { children: ReactNode }) {
  const { isReady, user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isReady && user) {
      router.replace("/");
    }
  }, [isReady, router, user]);

  if (!isReady || user) {
    return <PageLoader />;
  }

  return children;
}
