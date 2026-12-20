import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { connectGmail, takeOAuthState } from "@/lib/google";
import { publicOrigin } from "@/lib/http";

/* Google sends the user back here with a one-time code. */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const state = params.get("state");
  // The state row remembers the public redirect URI, so a proxy cannot break the way back.
  const saved = state ? takeOAuthState(state) : null;
  const origin = saved ? new URL(saved.redirect_uri).origin : publicOrigin(req);
  const back = (query: string) => NextResponse.redirect(`${origin}/settings?tab=apps&${query}`);

  const denied = params.get("error");
  if (denied) {
    const text = denied === "access_denied" ? "Gmail connection was cancelled. Nothing changed." : `Google returned an error: ${denied}`;
    return back(`error=${encodeURIComponent(text)}`);
  }

  const code = params.get("code");
  if (!code || !state) return back(`error=${encodeURIComponent("Google did not send a sign-in code. Try again.")}`);
  if (!saved) return back(`error=${encodeURIComponent("This sign-in link expired. Start the Gmail connection again.")}`);

  const user = await currentUser();
  if (!user || user.id !== saved.user_id) {
    return back(`error=${encodeURIComponent("Sign in to ChipBot again, then connect Gmail.")}`);
  }

  try {
    const email = await connectGmail(user.id, code, saved.redirect_uri);
    return back(`notice=${encodeURIComponent(`Gmail connected as ${email}. The bot can now send and search your mail after your approval.`)}`);
  } catch (err) {
    const text = err instanceof Error ? err.message : String(err);
    return back(`error=${encodeURIComponent(text)}`);
  }
}
