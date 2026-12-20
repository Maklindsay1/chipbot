import Link from "next/link";
import { ResetForm } from "@/components/ResetForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "Reset password · ChipBot" };

export default async function ResetPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <main className="page" style={{ maxWidth: 460 }}>
      <div className="page-head">
        <div>
          <p className="eyebrow">ChipBot</p>
          <h1>{token ? "Choose a new password" : "Reset your password"}</h1>
          <p>{token ? "The link works once and signs you out everywhere." : "We send a one-time link to your email."}</p>
        </div>
      </div>
      <div className="panel">
        <div className="panel-body">
          <ResetForm token={token ?? ""} />
        </div>
      </div>
      <p className="note" style={{ marginTop: 14 }}>
        <Link href="/">Back to sign in</Link>
      </p>
    </main>
  );
}
