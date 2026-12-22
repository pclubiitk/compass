"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LOGIN_POINT } from "@/features/students/lib/constant";

export default function RedirectIn5Sec() {
  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => {
    router.replace(`${LOGIN_POINT}?callbackUrl=${encodeURIComponent(pathname + window.location.search)}`);
  }, [pathname, router]);

  return (
    <div className="text-center p-8">
      Redirecting to login...
    </div>
  );
}
