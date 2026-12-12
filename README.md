# Quokka — Collaborative Research Workspace

> **Quokka is to collaborative research what Google Docs is to collaborative writing.**
>
> Google Docs assumes the object of collaboration is a document. Quokka assumes the object of collaboration is a **research project** — uniting each researcher's private scratchpad (`随手记`) and the team's focused project discussions, threads, math, and files inside a single project-first workspace, hosted 100% statically on **GitHub Pages** with a private **Supabase** backend.

---

## Core Features (v15)

### 1. Project Library & Access Control
- **Project-First Organization**: Every workspace is organized around a research project, never loose chat rooms.
- **Custom & Preset Categories**: When creating or editing a project, choose an existing category pill or type any custom category name (new custom categories are remembered automatically for future projects).
- **Clear Ownership & Permissions**:
  - Every project card displays its **Owner** (name + unique User ID, e.g. `AC-4821`).
  - **Owners** can edit title, category, and abstract/description, **Archive/Restore**, or **Delete** the project.
  - **Collaborators** see project title/category/abstract as a **Read-only Project README** (enforced by a Postgres trigger) and can **Leave** a project at any time.
- **Add-by-ID Collaboration**: Every user gets a unique ID (`AC-XXXX`). Add colleagues to a project instantly by entering their User ID.

### 2. All Private Notes Landing Page (`All Notes`)
- View **all** of your private notes across every project in one searchable, filterable hub, labelled by project.
- **Create Notes Directly from All Notes**: Pick any of your projects in the top composer, use that project's custom `#tags` (or add new ones), attach/drag-and-drop images & PDFs, write LaTeX math, and click **`+ Add New Note`**.
- **Full Note Retention**: If you leave a project or the owner deletes it, **all of your private notes, private images/PDFs, and saved conversation snapshots are permanently retained** in `All Notes` (tagged `Left project` or `Deleted project`).

### 3. Split-Screen Project Workspace
- Switch between **Notes**, **Split** (resizable divider), and **Discussion** layouts.

#### Left Pane — Private Quick Notes (`随手记`)
- **Database-Enforced Privacy**: Locked strictly to your account via Supabase Row-Level Security (RLS) — no collaborator or project owner can see your private notes or private attachments.
- **Titled Notes, Pinning, & Per-Project Custom `#tags`**: Add optional titles, pin notes to the top, define custom `#tags` per project inline or via **`# Tags`**, and filter/search instantly.
- **Private Images & PDFs**: Attach up to 6 files (PNG, JPEG, GIF, WebP, PDF; up to 10 MB each) via paperclip, clipboard paste, or **drag-and-drop** onto the Private Notes pane or an open Edit Note card.
- **Share Note to Discussion (`→` arrow)**: Posts a copy of your note into Project Discussion as a **light yellow note card** (bold larger title, standard message font for content, tiny `notes` badge at the bottom-right, plus copied attachments).

#### Right Pane — Project Discussion (Discord / Slack-Style)
- **Real-Time Chat & Reactions**: Live syncing across collaborators with emoji reactions (`👍`, `💡`, `📌`, `❓`).
- **Discord-Style Threads**: Start named threads from any message, reply with images/PDFs, browse all active threads in the Threads drawer, or rename a thread.
- **Pinned Messages**: Pin important messages, view the latest pin in the slim top summary bar, and open the **Pinned Messages** drawer to jump straight to any pin or unpin it.
- **Edit Own Messages & Replies**: Edit your own messages and thread replies inline with an `(edited)` timestamp indicator.
- **Drag & Drop Images/PDFs**: Drag files directly onto **Project Discussion** or an open **Thread Drawer**, or paste screenshots from your clipboard.

### 4. Multi-Conversation Hyperlinks Inside Private Notes
- Link **multiple** chat selections or entire threads into a single Private Note:
  - **Right-click** any message → `Select message(s)` or `Link to Private Note`
  - **Drag** selected message(s) into the Private Note composer
  - **Hover** a message or thread reply → `Link to Note`, or click **`Link Thread`** inside a thread header
- Never auto-creates a separate note — instead inserts an inline hyperlink token (e.g. `[[chat:c_abc123|Alice · 2 msgs]]`) right at your cursor (you can rename the text after `|`).
- Clicking any saved hyperlink opens a **compact floating popup window** showing all saved messages, timestamps, authors, LaTeX, and privately snapshotted images/PDFs (retained even if the project is left or deleted).

### 5. LaTeX Math Rendering (KaTeX)
Renders automatically in **Private Notes** (titles & bodies), **All Notes**, **Project Discussion**, **Threads**, **Pinned Messages**, and **Saved Conversation** popups:
- **Inline math**: `` `$E = mc^2$` `` or `` `\(E = mc^2\)` ``
- **Display (block) math**: `` `$$\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}$$` `` or `` `\[...\]` ``
- **Literal dollar sign**: `` `\$` `` (normal currency like `\$5 and \$10` stays plain text)

---

## File Structure

| File | Purpose |
| --- | --- |
| `index.html` | App entry point, Google Fonts, KaTeX CDN, Supabase JS CDN, favicon (`/Quokka/quokka-logo.svg`) |
| `styles.css` | Editorial ivory/teal theme, split-pane layout, yellow shared-note cards, drag-and-drop overlays, KaTeX styles |
| `app.js` | Complete client application (Auth, Projects, All Notes, Private Notes, Discussion, Threads, Realtime, Storage, KaTeX parser) |
| `config.js` | Supabase `SUPABASE_URL` and `SUPABASE_ANON_KEY` (publishable key) |
| `supabase/schema.sql` | Full idempotent Postgres schema: 9 tables, triggers, RPCs, RLS policies, private storage bucket policies |
| `quokka-logo.svg` | Your custom SVG brand logo (kept in your repo root at `/Quokka/quokka-logo.svg`) |
| `.nojekyll` | Tells GitHub Pages to serve static assets cleanly without Jekyll |

---

## Deployment & Admin Guide

### 1. Set Up Supabase (Free Tier: 500 MB DB + 1 GB Storage)
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New Query**, run `supabase/schema.sql`.
   - *Tip:* If your browser limits clipboard paste length, run the file in sections.
   - If upgrading from an older version without `message_bundle`, run:
     ```sql
     alter table public.private_notes add column if not exists message_bundle jsonb not null default '[]'::jsonb;
     notify pgrst, 'reload schema';
     ```
3. **Disable Public Sign-Ups** (for invite-only beta):
   - **Authentication → Sign In / Providers → User Signups** → toggle **"Allow new users to sign up"** **OFF** → **Save**.

### 2. Invite / Create Beta Users
1. Go to **Authentication → Users → Add user → Create new user**.
2. Enter their **Email** and initial **Password**, check **Auto Confirm User**, and click **Create user**.
3. A profile with a unique Researcher ID (e.g. `AC-4821`) is created automatically via trigger.
4. Users can sign in and click their name in the top bar (**Account Settings**) to set their display name, affiliation, and own password.

### 3. Configure & Publish on GitHub Pages
1. Verify `config.js` contains your Supabase Project URL and publishable key:
   ```js
   window.QUOKKA_CONFIG = {
     SUPABASE_URL: 'https://your-project-ref.supabase.co',
     SUPABASE_ANON_KEY: 'sb_publishable_...',
   };
   ```
2. Push all files to the `main` branch of your GitHub repository (keeping your `quokka-logo.svg` in the repo root).
3. In GitHub **Settings → Pages**, deploy from **`main`** / **`/ (root)`**.
4. Hard-refresh (`Cmd/Ctrl + Shift + R`) after pushing updates if your browser cached an older version.
