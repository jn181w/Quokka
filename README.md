# Quokka — Academic Thought Workspace (GitHub Pages + Supabase · Invite-Only)

A private, invite-only academic workspace combining:
- **Google Docs-style Project Library** (with clear project owner indicator on every card)
- **Private Quick Notes (`随手记`)** with titles, tags, pinning, and database-enforced privacy (Row-Level Security)
- **Discord-style Public Discussion & Threads** with real-time syncing and **image & PDF uploads** (up to 10 MB per file in Supabase Storage)
- **Admin-Only Account Creation + Add-by-ID Collaboration** — only you can create accounts, and every user gets a unique ID (e.g. `AC-4821`)

---

## 5-Minute Free Deployment Guide

### Step 1 — Create a Free Supabase Project & Lock Down Sign-Ups
1. Go to [supabase.com](https://supabase.com) and create a new free project.
2. Open **SQL Editor → New Query**, paste the entire contents of `supabase/schema.sql`, and click **Run**.
3. **Disable public sign-ups (enforced on the server):**
   - Go to **Authentication → Sign In / Providers → User Signups**
   - Toggle **"Allow new users to sign up"** **OFF** and click **Save**.
   - Now nobody on the internet can create an account — only you can add users from the Supabase Dashboard.

### Step 2 — Create Accounts for Yourself and Your Collaborators
1. In Supabase Dashboard, go to **Authentication → Users → Add user → Create new user**.
2. Enter their **Email**, set an initial **Password**, check **Auto Confirm User**, and click **Create user**.
3. A profile with a unique User ID (e.g. `AC-4821`) is automatically created for them!
   - You can view or customize anyone's name / `user_code` anytime in **Table Editor → `profiles`**.
   - When your colleague signs in for the first time, they can click their name in the top bar to open **Account Settings**, set their Full Name / Affiliation, and change their password.

### Step 3 — Add Your Supabase Credentials to `config.js`
1. In Supabase Dashboard, go to **Project Settings → Data API / API Keys**.
2. Paste your **Project URL** and **anon public / publishable** key into `config.js`:
   ```js
   window.QUOKKA_CONFIG = {
     SUPABASE_URL: 'https://your-project-ref.supabase.co',
     SUPABASE_ANON_KEY: 'your-publishable-key',
   };
   ```

### Step 4 — Host on GitHub Pages
1. Push the contents of `quokka-web.zip` to the root of a GitHub repository.
2. In your GitHub repo, go to **Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch** → **`main`** / **`/ (root)`** → **Save**.
4. Your live website will be available at `https://<your-username>.github.io/<repo-name>/` in ~1 minute!
