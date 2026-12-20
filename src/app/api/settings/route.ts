import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { all, get, nextId, now, run } from "@/lib/db";
import { deletePref } from "@/lib/prefs";
import { setDigest, sendDigest } from "@/lib/digest";
import { requireUser } from "@/lib/auth";
import { encryptKey } from "@/lib/util";
import { PROVIDERS } from "@/lib/router/providers";
import { CONNECTORS, setConnectorMock, type ConnectorId } from "@/lib/connectors";
import { jsonError } from "@/lib/http";
import { allowTool, forgetTool, setPref } from "@/lib/prefs";

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const body = (await req.json()) as {
      action?: string;
      provider?: string;
      key?: string;
      accountId?: string;
      mode?: string;
      content?: string;
      kind?: string;
      id?: string;
    };
    const action = body.action ?? "";

    if (action === "save_key") {
      const def = PROVIDERS.find((p) => p.id === body.provider);
      if (!def || def.id === "demo") throw new Error("Unknown provider");
      const key = (body.key ?? "").trim();
      if (!key) throw new Error("Paste a key first");
      if (def.accountEnv && !(body.accountId ?? "").trim()) throw new Error("This provider needs an account ID too");
      const meta = JSON.stringify({ accountId: (body.accountId ?? "").trim() });
      run(
        `INSERT INTO user_keys (user_id, provider, api_key, meta, created_at) VALUES (?,?,?,?,?)
         ON CONFLICT(user_id, provider) DO UPDATE SET api_key = excluded.api_key, meta = excluded.meta`,
        user.id,
        def.id,
        encryptKey(key),
        meta,
        now(),
      );
      run(
        "UPDATE provider_stats SET cooldown_until = 0, calls = 0, fail = 0 WHERE provider = ? AND user_id = ?",
        def.id,
        user.id,
      );
      return NextResponse.json({ ok: true });
    }

    if (action === "delete_key") {
      run("DELETE FROM user_keys WHERE user_id = ? AND provider = ?", user.id, body.provider ?? "");
      return NextResponse.json({ ok: true });
    }

    if (action === "connector_mode") {
      const def = CONNECTORS.find((c) => c.id === body.provider);
      if (!def) throw new Error("Unknown connector");
      if (def.id === "gmail") throw new Error("Use Connect with Google to turn Gmail on.");
      if (body.mode === "live") throw new Error(`Live ${def.label} is not available yet. It stays in mock mode.`);
      await setConnectorMock(user.id, def.id as ConnectorId);
      return NextResponse.json({ ok: true });
    }

    if (action === "connector_disconnect") {
      const def = CONNECTORS.find((c) => c.id === body.provider);
      if (!def) throw new Error("Unknown connector");
      await setConnectorMock(user.id, def.id as ConnectorId);
      return NextResponse.json({ ok: true });
    }

    if (action === "add_memory") {
      const content = (body.content ?? "").trim();
      if (!content) throw new Error("Write something to remember");
      const kind = body.kind === "preference" ? "preference" : "fact";
      run(
        "INSERT INTO memories (id, user_id, bot_id, kind, content, created_at) VALUES (?,?,?,?,?,?)",
        nextId("mem"),
        user.id,
        null,
        kind,
        content.slice(0, 1000),
        now(),
      );
      return NextResponse.json({ ok: true });
    }

    if (action === "delete_memory") {
      run("DELETE FROM memories WHERE id = ? AND user_id = ?", body.id ?? "", user.id);
      return NextResponse.json({ ok: true });
    }

    if (action === "review_first") {
      setPref(user.id, "approval.review", body.mode === "off" ? "off" : "on");
      return NextResponse.json({ ok: true });
    }

    if (action === "allow_tool") {
      if (!body.provider) throw new Error("Pick a tool");
      allowTool(user.id, body.provider);
      return NextResponse.json({ ok: true });
    }

    if (action === "forget_tool") {
      forgetTool(user.id, body.provider ?? "");
      return NextResponse.json({ ok: true });
    }

    if (action === "digest_toggle") {
      setDigest(user.id, body.mode === "on");
      return NextResponse.json({ ok: true });
    }

    if (action === "send_digest") {
      await sendDigest(user.id);
      return NextResponse.json({ ok: true, message: "Summary sent to your email." });
    }

    if (action === "api_token_rotate") {
      const token = crypto.randomBytes(24).toString("base64url");
      setPref(user.id, "api.token_hash", crypto.createHash("sha256").update(token).digest("hex"));
      return NextResponse.json({ ok: true, token });
    }

    if (action === "api_token_revoke") {
      deletePref(user.id, "api.token_hash");
      return NextResponse.json({ ok: true });
    }

    throw new Error("Unknown action");
  } catch (err) {
    return jsonError(err, 400);
  }
}

export async function GET() {
  try {
    const user = await requireUser();
    const keys = all<{ provider: string }>("SELECT provider FROM user_keys WHERE user_id = ?", user.id);
    return NextResponse.json({
      providers: PROVIDERS.map((p) => ({
        id: p.id,
        label: p.label,
        hasKey: keys.some((k) => k.provider === p.id),
        fromEnv: !!(p.keyEnv && process.env[p.keyEnv]),
      })),
      connectors: CONNECTORS,
      memories: get<{ n: number }>("SELECT COUNT(*) AS n FROM memories WHERE user_id = ?", user.id)?.n ?? 0,
    });
  } catch (err) {
    return jsonError(err, 401);
  }
}
