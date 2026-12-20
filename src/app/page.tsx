import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { AuthCard } from "@/components/AuthCard";
import { ThemeSwitch } from "@/components/Theme";

export default async function LandingPage() {
  const user = await currentUser();
  if (user) redirect("/office");

  return (
    <div className="landing">
      <header className="landing-head">
        <span className="brand">
          <span className="brand-mark"><i /></span>
          <span>ChipBot</span>
        </span>
        <span className="grow" />
        <ThemeSwitch compact />
        <Link className="btn btn-ghost btn-sm" href="#start">Sign in</Link>
        <Link className="btn btn-primary btn-sm" href="#start">Get started</Link>
      </header>

      <section className="hero">
        <h1>
          Bots with their
          <br />
          own <em>computer.</em>
        </h1>
        <p className="hero-lead">
          Give a bot a name and a job. ChipBot gives it a Linux computer with a browser, files and a terminal.
          Talk to it like a coworker. It asks before risky steps.
        </p>
        <div className="hero-actions">
          <Link href="#start" className="btn btn-primary">Hire your first bot</Link>
          <Link href="/settings" className="btn">How free models work</Link>
        </div>

        <ul className="feature-list">
          <li><span className="tick" /><span><b>One model router.</b> Gemini, Groq, OpenRouter, Cloudflare, GLM, local Ollama — your key or none at all.</span></li>
          <li><span className="tick" /><span><b>Its computer.</b> Watch the browser, the files and the terminal from the side panel.</span></li>
          <li><span className="tick" /><span><b>Approvals in the chat.</b> Mail, Slack, calendar and deletes wait for one tap.</span></li>
          <li><span className="tick" /><span><b>Routines and memory.</b> Teach a task once, keep preferences across chats.</span></li>
        </ul>
      </section>

      <section className="auth-section" id="start">
        <AuthCard />
      </section>
    </div>
  );
}
