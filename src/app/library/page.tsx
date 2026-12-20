import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { botRoster } from "@/lib/roster";
import { treeBotFiles } from "@/lib/sandbox";
import { Shell } from "@/components/Shell";
import { fmtClock } from "@/lib/format";

export const dynamic = "force-dynamic";

type Row = { name: string; path: string; size: number };

function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/* Everything the bots made, in one place. Files download from the bot workspace. */
export default async function LibraryPage() {
  const user = await currentUser();
  if (!user) redirect("/");

  const roster = botRoster(user.id);
  // Own bots and bots a teammate shared with you.
  const bots = roster.map((b) => ({ id: b.id, name: b.name, created_at: b.created_at }));
  const groups = bots.map((b) => {
    let files: Row[] = [];
    try {
      files = treeBotFiles(b.id);
    } catch {
      files = [];
    }
    return { bot: b, files };
  });
  const total = groups.reduce((n, g) => n + g.files.length, 0);

  return (
    <Shell user={{ name: user.name, email: user.email }} bots={roster}>
      <div className="page">
        <div className="page-head">
          <div>
            <p className="eyebrow">Files from every bot</p>
            <h1>Library</h1>
            <p>Notes, reports, downloads and uploads. Each file lives in its bot&apos;s computer.</p>
          </div>
          <span className="pill">{total} {total === 1 ? "file" : "files"}</span>
        </div>

        {groups.length === 0 && (
          <div className="panel">
            <div className="panel-body">
              <p className="note">No bots yet. Create one and ask it to save a file.</p>
              <Link className="btn btn-primary btn-sm" href="/office">Go to the office</Link>
            </div>
          </div>
        )}

        {groups.map(({ bot, files }) => (
          <div className="panel library-group" key={bot.id}>
            <div className="panel-head">
              <h2>{bot.name}</h2>
              <span className="tiny faint">
                {files.length} {files.length === 1 ? "file" : "files"} · started {fmtClock(bot.created_at)}
              </span>
            </div>
            {files.length === 0 ? (
              <div className="panel-body">
                <p className="note">Nothing saved yet. Ask {bot.name} to write a note or save a report.</p>
              </div>
            ) : (
              files.map((f) => (
                <a
                  className="file-row lib-file"
                  key={f.path}
                  href={`/api/bots/${bot.id}/file?path=${encodeURIComponent(f.path)}`}
                  download={f.name}
                >
                  <span className="file-ico" />
                  <span className="nowrap">{f.path}</span>
                  <span className="sz">{sizeLabel(f.size)}</span>
                </a>
              ))
            )}
          </div>
        ))}
      </div>
    </Shell>
  );
}
