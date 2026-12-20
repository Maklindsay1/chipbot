import Link from "next/link";

export const dynamic = "force-dynamic";

/* What the app keeps, where it goes, and what it never does. Store listings
   need a public page for this, so it must stay true when features change. */

export const metadata = {
  title: "Privacy · ChipBot",
};

export default function PrivacyPage() {
  return (
    <main className="page" style={{ maxWidth: 760 }}>
      <div className="page-head">
        <div>
          <p className="eyebrow">ChipBot</p>
          <h1>Privacy</h1>
          <p>What this app keeps, who sees it, and how to remove it.</p>
        </div>
        <Link href="/" className="btn btn-sm">
          Back to ChipBot
        </Link>
      </div>

      <div className="panel">
        <div className="panel-body stack">
          <div>
            <h2 style={{ fontSize: 15 }}>What we store</h2>
            <p className="note tight">
              Your email address and password hash, your bots, chats, tasks, routines, memory notes and the
              files a bot makes. All of it sits in this deployment&apos;s own database and file store. If a bot is
              shared with a team, its chat, tasks and files are visible to every member of that bot, and your
              name and email are shown to them in its Team list.
            </p>
          </div>

          <div>
            <h2 style={{ fontSize: 15 }}>Where messages go</h2>
            <p className="note tight">
              To answer you, ChipBot sends your message and recent chat history to the AI model provider that
              serves the request. With your own key, that traffic goes to your provider account. No message is
              sent to any other party.
            </p>
            <p className="note tight">
              When no key is set, ChipBot may use public free model slots that need no account (OVHcloud AI
              Endpoints, the Kilo gateway and Pollinations). Your prompt then goes to that company, with no key,
              and their free limits apply. The server owner can turn these free slots off.
            </p>
          </div>

          <div>
            <h2 style={{ fontSize: 15 }}>Microphone and voice</h2>
            <p className="note tight">
              The mic starts only after you tap the mic button and allow it in your browser. Audio is turned
              into text by your browser&apos;s speech service, which may be run by the browser maker. ChipBot
              does not store audio. The mic stops while the bot speaks, and it stops when you end the call.
            </p>
          </div>

          <div>
            <h2 style={{ fontSize: 15 }}>Connected Google account</h2>
            <p className="note tight">
              If you connect Gmail, Google gives ChipBot a token that can send mail and read mail for the account
              you picked. You approve each send in the app. ChipBot stores the token encrypted and uses it only
              for your bots. It does not sell Google user data, use it for ads, or share it with anyone else.
              Disconnect in Settings to revoke the token at Google and remove it here.
            </p>
          </div>

          <div>
            <h2 style={{ fontSize: 15 }}>Email from ChipBot</h2>
            <p className="note tight">
              ChipBot sends your address only these mails: a password reset link when you ask for one, and the daily
              routine summary if you turn it on. Your address is not used for marketing and is not sold.
            </p>
          </div>

          <div>
            <h2 style={{ fontSize: 15 }}>Keys and secrets</h2>
            <p className="note tight">
              Provider keys you add are encrypted with AES-256-GCM before they are saved. They are used only
              for your own requests.
            </p>
          </div>

          <div>
            <h2 style={{ fontSize: 15 }}>Sponsors, no trackers</h2>
            <p className="note tight">
              ChipBot has no ad network scripts, no analytics and no third-party trackers. It sets one cookie, and
              only to keep you signed in.
            </p>
            <p className="note tight">
              Some builds show one small line of sponsor text, labeled “Sponsored”, and one sponsor card. That text
              comes from this server. It does not load anything from the sponsor, and it does not follow you. If you
              tap the link, the sponsor site opens in a new tab and its own privacy policy applies there.
            </p>
          </div>

          <div>
            <h2 style={{ fontSize: 15 }}>Payments</h2>
            <p className="note tight">
              The Pro plan is paid through Stripe. ChipBot never sees or stores your card; Stripe handles the payment and
              sends ChipBot only a plan status and a customer id.
            </p>
          </div>

          <div>
            <h2 style={{ fontSize: 15 }}>Delete your data</h2>
            <p className="note tight">
              Delete a bot to remove its chats, files, tasks and memory. Delete your account in Settings, Account to
              remove everything tied to it: bots, chats, files, memory notes, connected Google token and API token. You can
              also download a copy of your data first. Deleting a bot also removes its computer workspace and
              ends access for everyone it was shared with.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
