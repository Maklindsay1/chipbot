import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { buildAuthUrl, createOAuthState, gmailRedirectUri, googleConfigured } from "@/lib/google";
import { publicOrigin } from "@/lib/http";

/* Start Google sign-in for Gmail. The user comes back to the callback route. */
export async function GET(req: NextRequest) {
  const origin = publicOrigin(req);
  const user = await currentUser();
  if (!user) return NextResponse.redirect(`${origin}/`);

  if (!googleConfigured()) {
    const text = encodeURIComponent(
      "Gmail sign-in needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET on the server.",
    );
    return NextResponse.redirect(`${origin}/settings?tab=apps&error=${text}`);
  }

  const redirectUri = gmailRedirectUri(origin);
  const state = createOAuthState(user.id, redirectUri);
  return NextResponse.redirect(buildAuthUrl({ state, redirectUri, loginHint: user.email }));
}
