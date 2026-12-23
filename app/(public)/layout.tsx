import Link from "next/link";
import { Suspense } from "react";

import {
  PublicHeaderAuthAction,
  PublicHeaderSignInLink,
} from "@/components/public-header-auth-action";
import { PublicFooter } from "@/components/public-information";

export default function PublicInformationLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <header className="depth-chrome border-b">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <Link href="/" className="rounded-sm text-lg font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">WatchFlow</Link>
          <Suspense fallback={<PublicHeaderSignInLink />}>
            <PublicHeaderAuthAction />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 sm:py-14">{children}</main>
      <PublicFooter />
    </div>
  );
}
