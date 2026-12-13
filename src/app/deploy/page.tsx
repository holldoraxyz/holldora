import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { CREATION_BYTES, CREATION_SHA256 } from "@/lib/contracts/meta";
import { DeployPanel } from "./DeployPanel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Deploy (local)", robots: { index: false, follow: false } };

// Owner tool, local only: on any public host this route is a 404.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export default async function DeployPage() {
  const host = (await headers()).get("host") ?? "";
  if (!LOCAL_HOST.test(host)) notFound();
  return (
    <section className="hd-section pt-[112px]">
      <div className="hd-wrap max-w-[860px]">
        <h1 className="hd-h2">Deploy HolldoraLedger</h1>
        <p className="mt-2 text-[14px] text-subtle">Local owner tool. Not linked anywhere and a 404 on every public host.</p>
        <div className="mt-6">
          <DeployPanel sha256={CREATION_SHA256} bytes={CREATION_BYTES} />
        </div>
      </div>
    </section>
  );
}
