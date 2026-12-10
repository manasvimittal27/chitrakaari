import type { Metadata } from "next";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Admin area. Every page and Server Action checks the allowlist itself (requireAdmin). */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6">
      {children}
    </main>
  );
}
