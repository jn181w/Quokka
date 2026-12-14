(() => {
  const QUICK_TAGS = ['idea', 'citation', 'method', 'question', 'todo'];
  const QUICK_REACTIONS = ['👍', '💡', '📌', '❓'];
  const PROJECT_TAGS = ['Paper Draft', 'Literature Review', 'Experiment', 'Grant Proposal', 'Seminar', 'Research'];
  const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf']);
  const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
  const LOCAL_CFG_KEY = 'quokka_supabase_local_cfg_v1';
  const GENERAL_NOTE_KEY = '__general__';

  let sb = null;
  const signedUrlCache = new Map(); // storage_path -> { url, expiresAt }

  const state = {
    configured: false,
    user: null, // { id (uuid), userCode (AC-XXXX), name, affiliation, avatarColor }
    authMode: 'login',
    authError: '',
    authNotice: '',
    loading: true,
    landingView: 'projects', // 'projects' | 'all-notes'
    projects: [],
    allNotes: [],
    allNotesLoading: false,
    allNotesProjectFilter: 'all',
    allNotesTagFilter: 'all',
    allNotesPinnedOnly: false,
    allNotesSearch: '',
    editingAllNoteId: null,
    allNoteTargetProjectId: GENERAL_NOTE_KEY,
    allNoteComposerTags: [],
    allNotePendingFiles: [],
    allNoteCaptureError: '',
    allNoteTagsByProject: {},
    projectFilter: 'all', // 'all' | 'owned' | 'shared' | 'archived'
    projectSearch: '',
    libraryActionMode: null, // null | 'archive' | 'delete'
    selectedProjectIds: [],
    activeProject: null,
    notes: [],
    projectNoteTags: [...QUICK_TAGS],
    noteFilterTag: 'all',
    notePinnedOnly: false,
    noteSearch: '',
    composerTags: [],
    editingNoteId: null,
    editingNoteTags: [],
    editingNoteBundles: [],
    pendingNoteFiles: [], // { tempId, file, previewUrl }
    pendingEditNoteFiles: [],
    removedEditNoteAttIds: [],
    pendingNoteBundles: [], // array of { id, label, messages: [...] }
    noteCaptureError: '',
    uploadingNote: false,
    messages: [],
    selectedMessageIds: [],
    activeThreadMessageId: null,
    activeThreadReplies: [],
    showAllThreadsIndex: false,
    showPinnedDrawer: false,
    editingMessageId: null,
    editingReplyId: null,
    pendingChatFiles: [], // { tempId, file, previewUrl }
    pendingThreadFiles: [],
    uploading: false,
    layoutMode: 'split',
    splitPercent: 48,
    realtimeChannel: null,
    refreshTimer: null,
  };

  // ---- Icons ----
  const icons = {
    book: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>`,
    lock: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
    users: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
    userPlus: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/></svg>`,
    plus: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg>`,
    archive: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/></svg>`,
    restore: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>`,
    search: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
    back: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>`,
    copy: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`,
    pin: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" x2="12" y1="17" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/></svg>`,
    thread: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
    branch: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="6" x2="6" y1="3" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg>`,
    send: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>`,
    paperclip: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>`,
    download: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>`,
    edit: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>`,
    trash: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`,
    shareRight: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>`,
    saveLeft: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg>`,
    link: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`,
    checkSquare: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>`,
    grip: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/></svg>`,
    close: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`,
    logout: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>`,
  };

  // ---- Utilities ----
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderLatexExpr(expr, displayMode) {
    const trimmed = String(expr || '').trim();
    if (!trimmed) return '';
    if (window.katex && typeof window.katex.renderToString === 'function') {
      try {
        const rendered = window.katex.renderToString(trimmed, {
          displayMode: Boolean(displayMode),
          throwOnError: false,
          strict: false,
          trust: false,
        });
        return displayMode
          ? `<span class="math-display">${rendered}</span>`
          : `<span class="math-inline">${rendered}</span>`;
      } catch {}
    }
    return esc(displayMode ? `$$${trimmed}$$` : `$${trimmed}$`);
  }

  function renderTextWithLatex(str) {
    const text = String(str ?? '');
    if (!text) return '';
    if (!text.includes('$') && !text.includes('\\(') && !text.includes('\\[')) {
      return esc(text);
    }

    let out = '';
    let i = 0;
    let plainStart = 0;
    const len = text.length;

    const flushPlain = (end) => {
      if (end > plainStart) out += esc(text.slice(plainStart, end));
    };

    while (i < len) {
      const ch = text[i];

      // Escaped literal dollar: \$ -> $
      if (ch === '\\' && text[i + 1] === '$') {
        flushPlain(i);
        out += '$';
        i += 2;
        plainStart = i;
        continue;
      }

      // Display math: \[ ... \]
      if (ch === '\\' && text[i + 1] === '[') {
        const closeIdx = text.indexOf('\\]', i + 2);
        if (closeIdx !== -1) {
          flushPlain(i);
          out += renderLatexExpr(text.slice(i + 2, closeIdx), true);
          i = closeIdx + 2;
          plainStart = i;
          continue;
        }
      }

      // Inline math: \( ... \)
      if (ch === '\\' && text[i + 1] === '(') {
        const closeIdx = text.indexOf('\\)', i + 2);
        if (closeIdx !== -1) {
          flushPlain(i);
          out += renderLatexExpr(text.slice(i + 2, closeIdx), false);
          i = closeIdx + 2;
          plainStart = i;
          continue;
        }
      }

      // Display math: $$ ... $$
      if (ch === '$' && text[i + 1] === '$') {
        let closeIdx = i + 2;
        let found = -1;
        while (closeIdx < len - 1) {
          if (text[closeIdx] === '\\') {
            closeIdx += 2;
            continue;
          }
          if (text[closeIdx] === '$' && text[closeIdx + 1] === '$') {
            found = closeIdx;
            break;
          }
          closeIdx++;
        }
        if (found > i + 2) {
          flushPlain(i);
          out += renderLatexExpr(text.slice(i + 2, found), true);
          i = found + 2;
          plainStart = i;
          continue;
        }
      }

      // Inline math: $ ... $ (single-line, non-space edges, avoids $5 and $10 currency)
      if (ch === '$' && text[i + 1] !== '$' && text[i + 1] && !/[\s\n]/.test(text[i + 1])) {
        let j = i + 1;
        let found = -1;
        while (j < len) {
          if (text[j] === '\n') break;
          if (text[j] === '\\') {
            j += 2;
            continue;
          }
          if (text[j] === '$') {
            const prevChar = text[j - 1];
            const nextChar = text[j + 1] || '';
            if (prevChar && !/[\s]/.test(prevChar) && !/[0-9]/.test(nextChar)) {
              found = j;
            }
            break;
          }
          j++;
        }
        if (found > i + 1) {
          flushPlain(i);
          out += renderLatexExpr(text.slice(i + 1, found), false);
          i = found + 1;
          plainStart = i;
          continue;
        }
      }

      i++;
    }

    flushPlain(len);
    return out;
  }

  const SHARED_NOTE_PREFIX = '__QUOKKA_SHARED_NOTE__:';

  function encodeSharedNoteMessage(title, content) {
    const cleanContent = String(content || '')
      .replace(/\[\[chat:[^|\]]+\|([^\]]*)\]\]/g, '$1')
      .replace(/\[\[chat:[^\]]+\]\]/g, '[Saved conversation]')
      .trim();
    return `${SHARED_NOTE_PREFIX}${JSON.stringify({
      title: String(title || '').trim(),
      content: cleanContent,
    })}`;
  }

  function parseSharedNoteMessage(raw) {
    const str = String(raw ?? '');
    if (!str.startsWith(SHARED_NOTE_PREFIX)) return null;
    try {
      const data = JSON.parse(str.slice(SHARED_NOTE_PREFIX.length));
      if (data && typeof data === 'object') {
        return {
          title: typeof data.title === 'string' ? data.title : '',
          content: typeof data.content === 'string' ? data.content : '',
        };
      }
    } catch {}
    return null;
  }

  function getMessagePlainText(raw) {
    const shared = parseSharedNoteMessage(raw);
    if (shared) {
      return [shared.title, shared.content].filter(Boolean).join(' — ');
    }
    return String(raw ?? '');
  }

  function renderMessageBodyHtml(raw, editedAt, { compact = false, attachmentsHtml = '' } = {}) {
    const shared = parseSharedNoteMessage(raw);
    if (shared) {
      return `
        <div class="shared-note-card">
          ${shared.title ? `<div class="shared-note-title">${renderTextWithLatex(shared.title)}</div>` : ''}
          ${shared.content ? `<div class="shared-note-body">${renderTextWithLatex(shared.content)}</div>` : ''}
          ${attachmentsHtml ? `<div class="shared-note-attachments">${attachmentsHtml}</div>` : ''}
          <div class="shared-note-footer">
            <span>${editedAt ? renderEditedTagHtml(editedAt) : ''}</span>
            <span class="shared-note-badge">notes</span>
          </div>
        </div>
      `;
    }
    const textHtml = raw
      ? `<div class="message-text"${compact ? ' style="font-size:13.5px;"' : ''}>${renderTextWithLatex(raw)}${renderEditedTagHtml(editedAt)}</div>`
      : '';
    return `${textHtml}${attachmentsHtml || ''}`;
  }

  function initials(name) {
    const parts = String(name || '?')
      .trim()
      .split(/\s+/)
      .filter((p) => !/^(dr|prof|mr|mrs|ms|mx)\.?$/i.test(p));
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function avatarHtml(user, size = 28) {
    if (!user) return '';
    const fontSize = Math.max(10, Math.round(size * 0.39));
    return `<span class="avatar" style="width:${size}px;height:${size}px;font-size:${fontSize}px;background:${esc(user.avatarColor || '#1F4E46')}" title="${esc(user.name)} (${esc(user.userCode || '')})">${esc(initials(user.name))}</span>`;
  }

  function timeAgo(iso) {
    if (!iso) return '';
    const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function formatFullDate(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  }

  function formatBytes(bytes) {
    if (!bytes || bytes < 1024) return `${bytes || 0} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function toast(message) {
    const root = document.getElementById('toast-root');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    root.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }

  async function copyText(text, label = 'Copied') {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${label}: ${text}`);
    } catch {
      toast(text);
    }
  }

  function mapProfile(p) {
    if (!p) return null;
    return {
      id: p.id,
      userCode: p.user_code,
      name: p.name,
      affiliation: p.affiliation || '',
      avatarColor: p.avatar_color || '#1F4E46',
    };
  }

  // ---- Config & Supabase Initialization ----
  function getSupabaseConfig() {
    const cfg = window.QUOKKA_CONFIG || window.MARGINALIA_CONFIG || {};
    if (cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY) {
      return { url: cfg.SUPABASE_URL.trim(), key: cfg.SUPABASE_ANON_KEY.trim() };
    }
    try {
      const saved = JSON.parse(localStorage.getItem(LOCAL_CFG_KEY) || '{}');
      if (saved.url && saved.key) return saved;
    } catch {}
    return null;
  }

  async function resolveSignedUrl(storagePath) {
    if (!storagePath) return '';
    const cached = signedUrlCache.get(storagePath);
    if (cached && cached.expiresAt > Date.now() + 60_000) return cached.url;
    const { data, error } = await sb.storage.from('project-attachments').createSignedUrl(storagePath, 3600);
    if (error || !data?.signedUrl) return '';
    signedUrlCache.set(storagePath, { url: data.signedUrl, expiresAt: Date.now() + 3600 * 1000 });
    return data.signedUrl;
  }

  async function hydrateAttachments(rows) {
    const out = [];
    for (const r of rows || []) {
      const url = await resolveSignedUrl(r.storage_path);
      out.push({
        id: r.id,
        projectId: r.project_id,
        filename: r.filename,
        mimeType: r.mime_type,
        sizeBytes: r.size_bytes,
        storagePath: r.storage_path,
        url,
        createdAt: r.created_at,
      });
    }
    return out;
  }

  // ---- Data Loaders ----
  async function loadMyProfile(userId) {
    const { data, error } = await sb.from('profiles').select('*').eq('id', userId).maybeSingle();
    if (error) throw new Error(`Profile query failed: ${error.message}`);
    if (data) return mapProfile(data);

    // Self-heal if user was created before the trigger existed
    const { data: ensured, error: rpcErr } = await sb.rpc('ensure_my_profile');
    if (!rpcErr && ensured) {
      const row = Array.isArray(ensured) ? ensured[0] : ensured;
      if (row) return mapProfile(row);
    }

    throw new Error(
      rpcErr
        ? `Signed in, but profile setup failed (${rpcErr.message}). Please run the profile backfill SQL in Supabase SQL Editor.`
        : 'Signed in, but no profile row exists in public.profiles for this user. Please run the profile backfill SQL in Supabase SQL Editor.'
    );
  }

  async function loadProjects() {
    const { data: projectsRaw, error } = await sb
      .from('projects')
      .select(`
        id, title, description, tag, owner_id, archived, created_at, updated_at,
        project_members ( role, added_at, profiles ( id, user_code, name, affiliation, avatar_color ) )
      `)
      .order('updated_at', { ascending: false });
    if (error) throw error;

    const projectIds = (projectsRaw || []).map((p) => p.id);
    const noteCountMap = new Map();
    const msgCountMap = new Map();
    const threadCountMap = new Map();

    if (projectIds.length) {
      const [notesRes, msgsRes, repliesRes] = await Promise.all([
        sb.from('private_notes').select('project_id').in('project_id', projectIds).eq('user_id', state.user.id),
        sb.from('messages').select('id, project_id, thread_title').in('project_id', projectIds),
        sb.from('thread_replies').select('message_id, project_id').in('project_id', projectIds),
      ]);
      for (const n of notesRes.data || []) {
        noteCountMap.set(n.project_id, (noteCountMap.get(n.project_id) || 0) + 1);
      }
      const replyMsgIds = new Set((repliesRes.data || []).map((r) => r.message_id));
      for (const m of msgsRes.data || []) {
        msgCountMap.set(m.project_id, (msgCountMap.get(m.project_id) || 0) + 1);
        if (m.thread_title || replyMsgIds.has(m.id)) {
          threadCountMap.set(m.project_id, (threadCountMap.get(m.project_id) || 0) + 1);
        }
      }
    }

    state.projects = (projectsRaw || []).map((p) => {
      const members = (p.project_members || [])
        .map((pm) => ({ ...mapProfile(pm.profiles), role: pm.role, addedAt: pm.added_at }))
        .filter((m) => m.id)
        .sort((a, b) => (a.role === 'owner' ? -1 : b.role === 'owner' ? 1 : 0));

      return {
        id: p.id,
        title: p.title,
        description: p.description,
        tag: p.tag,
        ownerId: p.owner_id,
        archived: Boolean(p.archived),
        createdAt: p.created_at,
        updatedAt: p.updated_at,
        members,
        stats: {
          myPrivateNotes: noteCountMap.get(p.id) || 0,
          messages: msgCountMap.get(p.id) || 0,
          threads: threadCountMap.get(p.id) || 0,
        },
      };
    });
  }

  async function loadProjectDetails(projectId) {
    const { data: p, error } = await sb
      .from('projects')
      .select(`
        id, title, description, tag, owner_id, created_at, updated_at,
        project_members ( role, added_at, profiles ( id, user_code, name, affiliation, avatar_color ) )
      `)
      .eq('id', projectId)
      .single();
    if (error) throw error;
    const members = (p.project_members || [])
      .map((pm) => ({ ...mapProfile(pm.profiles), role: pm.role, addedAt: pm.added_at }))
      .filter((m) => m.id)
      .sort((a, b) => (a.role === 'owner' ? -1 : b.role === 'owner' ? 1 : 0));
    state.activeProject = {
      id: p.id,
      title: p.title,
      description: p.description,
      tag: p.tag,
      ownerId: p.owner_id,
      createdAt: p.created_at,
      updatedAt: p.updated_at,
      members,
    };
  }

  function normalizeNoteTag(raw) {
    return String(raw || '')
      .trim()
      .replace(/^#+/, '')
      .replace(/\s+/g, '-')
      .replace(/[#<>"'`\\]/g, '')
      .slice(0, 28);
  }

  async function saveProjectNoteTags(projectId, nextTags) {
    const cleaned = [];
    const seen = new Set();
    for (const raw of nextTags || []) {
      const t = normalizeNoteTag(raw);
      if (!t) continue;
      const key = t.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      cleaned.push(t);
    }
    state.projectNoteTags = cleaned;
    const { error } = await sb.from('private_note_settings').upsert(
      {
        project_id: projectId,
        user_id: state.user.id,
        custom_tags: cleaned,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'project_id,user_id' }
    );
    if (error) {
      toast('Tag updated locally — run the latest SQL migration in Supabase to persist custom #tags.');
    }
    return cleaned;
  }

  async function loadPrivateNotes(projectId) {
    const [notesRes, settingsRes, attsRes] = await Promise.all([
      sb
        .from('private_notes')
        .select('*')
        .eq('project_id', projectId)
        .eq('user_id', state.user.id)
        .order('pinned', { ascending: false })
        .order('updated_at', { ascending: false }),
      sb
        .from('private_note_settings')
        .select('custom_tags')
        .eq('project_id', projectId)
        .eq('user_id', state.user.id)
        .maybeSingle(),
      sb
        .from('attachments')
        .select('*')
        .eq('project_id', projectId)
        .eq('uploader_id', state.user.id)
        .order('created_at', { ascending: true }),
    ]);
    if (notesRes.error) throw notesRes.error;

    if (!settingsRes.error && settingsRes.data && Array.isArray(settingsRes.data.custom_tags)) {
      state.projectNoteTags = settingsRes.data.custom_tags;
    } else {
      state.projectNoteTags = [...QUICK_TAGS];
    }

    const rawNoteAtts = (!attsRes.error ? attsRes.data || [] : []).filter((a) => Boolean(a.note_id));
    const hydratedNoteAtts = rawNoteAtts.length ? await hydrateAttachments(rawNoteAtts) : [];
    const attsByNote = new Map();
    for (const a of hydratedNoteAtts) {
      const raw = rawNoteAtts.find((x) => x.id === a.id);
      if (raw?.note_id) {
        if (!attsByNote.has(raw.note_id)) attsByNote.set(raw.note_id, []);
        attsByNote.get(raw.note_id).push(a);
      }
    }

    state.notes = (notesRes.data || []).map((n) => ({
      id: n.id,
      projectId: n.project_id,
      userId: n.user_id,
      title: n.title || '',
      content: n.content || '',
      tags: n.tags || [],
      messageBundles: normalizeNoteBundles(n.message_bundle),
      pinned: Boolean(n.pinned),
      attachments: attsByNote.get(n.id) || [],
      createdAt: n.created_at,
      updatedAt: n.updated_at,
    }));
  }

  async function loadDiscussion(projectId) {
    const [msgsRes, repliesRes, reactsRes, attsRes] = await Promise.all([
      sb
        .from('messages')
        .select('*, author:profiles!messages_author_id_fkey ( id, user_code, name, affiliation, avatar_color )')
        .eq('project_id', projectId)
        .order('created_at', { ascending: true }),
      sb
        .from('thread_replies')
        .select('*, author:profiles!thread_replies_author_id_fkey ( id, user_code, name, affiliation, avatar_color )')
        .eq('project_id', projectId)
        .order('created_at', { ascending: true }),
      sb.from('message_reactions').select('*').eq('project_id', projectId),
      sb.from('attachments').select('*').eq('project_id', projectId).order('created_at', { ascending: true }),
    ]);
    if (msgsRes.error) throw msgsRes.error;

    const discussionRawAtts = (attsRes.data || []).filter((a) => !a.note_id);
    const allAtts = await hydrateAttachments(discussionRawAtts);
    const attsByMsg = new Map();
    const attsByReply = new Map();
    for (const a of allAtts) {
      if (a.storagePath) {
        const raw = discussionRawAtts.find((x) => x.id === a.id);
        if (raw?.message_id) {
          if (!attsByMsg.has(raw.message_id)) attsByMsg.set(raw.message_id, []);
          attsByMsg.get(raw.message_id).push(a);
        }
        if (raw?.reply_id) {
          if (!attsByReply.has(raw.reply_id)) attsByReply.set(raw.reply_id, []);
          attsByReply.get(raw.reply_id).push(a);
        }
      }
    }

    const reactsByMsg = new Map();
    for (const r of reactsRes.data || []) {
      if (!reactsByMsg.has(r.message_id)) reactsByMsg.set(r.message_id, new Map());
      const m = reactsByMsg.get(r.message_id);
      if (!m.has(r.emoji)) m.set(r.emoji, []);
      m.get(r.emoji).push(r.user_id);
    }

    const repliesByMsg = new Map();
    for (const rep of repliesRes.data || []) {
      const formatted = {
        id: rep.id,
        messageId: rep.message_id,
        projectId: rep.project_id,
        content: rep.content || '',
        editedAt: rep.edited_at || null,
        createdAt: rep.created_at,
        author: mapProfile(rep.author) || { id: rep.author_id, userCode: '', name: 'Member', avatarColor: '#2B4C7E' },
        attachments: attsByReply.get(rep.id) || [],
      };
      if (!repliesByMsg.has(rep.message_id)) repliesByMsg.set(rep.message_id, []);
      repliesByMsg.get(rep.message_id).push(formatted);
    }

    state.messages = (msgsRes.data || []).map((m) => {
      const author = mapProfile(m.author) || { id: m.author_id, userCode: '', name: 'Member', avatarColor: '#1F4E46' };
      const attachments = attsByMsg.get(m.id) || [];
      const replies = repliesByMsg.get(m.id) || [];
      const rMap = reactsByMsg.get(m.id) || new Map();
      const reactions = Array.from(rMap.entries()).map(([emoji, userIds]) => ({
        emoji,
        count: userIds.length,
        userIds,
      }));
      const hasThread = Boolean(m.thread_title) || replies.length > 0;
      const lastReply = replies.length ? replies[replies.length - 1] : null;
      const fallbackTitle =
        (m.content || '').slice(0, 60) || (attachments[0] ? `Discussion on ${attachments[0].filename}` : 'Thread');

      return {
        id: m.id,
        projectId: m.project_id,
        content: m.content || '',
        pinned: Boolean(m.pinned),
        editedAt: m.edited_at || null,
        createdAt: m.created_at,
        author,
        attachments,
        reactions,
        replies,
        thread: hasThread
          ? {
              title: m.thread_title || fallbackTitle,
              replyCount: replies.length,
              lastReplyAt: lastReply ? lastReply.createdAt : m.created_at,
              lastAuthorName: lastReply ? lastReply.author.name : author.name,
            }
          : null,
      };
    });

    if (state.activeThreadMessageId) {
      const parent = state.messages.find((m) => m.id === state.activeThreadMessageId);
      state.activeThreadReplies = parent ? parent.replies : [];
    }
  }

  // ---- Supabase Realtime Subscription ----
  function unsubscribeRealtime() {
    if (state.realtimeChannel && sb) {
      sb.removeChannel(state.realtimeChannel);
      state.realtimeChannel = null;
    }
    clearTimeout(state.refreshTimer);
  }

  function subscribeProjectRealtime(projectId) {
    unsubscribeRealtime();
    let pendingNotesRefresh = false;
    const scheduleRefresh = (alsoRefreshNotes = false) => {
      if (alsoRefreshNotes) pendingNotesRefresh = true;
      clearTimeout(state.refreshTimer);
      state.refreshTimer = setTimeout(async () => {
        if (!state.activeProject || state.activeProject.id !== projectId) return;
        const doNotes = pendingNotesRefresh;
        pendingNotesRefresh = false;
        try {
          const tasks = [loadProjectDetails(projectId), loadDiscussion(projectId)];
          if (doNotes) tasks.push(loadPrivateNotes(projectId));
          await Promise.all(tasks);
          if (state.activeThreadMessageId && !state.messages.some((m) => m.id === state.activeThreadMessageId)) {
            state.activeThreadMessageId = null;
            state.activeThreadReplies = [];
          }
          renderWorkspaceHeader();
          if (!state.editingMessageId && !state.editingReplyId && !state.selectedMessageIds.length) {
            renderDiscussionPane();
          }
          if (doNotes && !state.editingNoteId) {
            const prevTitle = document.getElementById('quick-note-title-input')?.value || '';
            const prevBody = document.getElementById('quick-note-input')?.value || '';
            renderPrivatePane();
            const tEl = document.getElementById('quick-note-title-input');
            const bEl = document.getElementById('quick-note-input');
            if (tEl) tEl.value = prevTitle;
            if (bEl) bEl.value = prevBody;
          }
        } catch {}
      }, 220);
    };

    const filter = `project_id=eq.${projectId}`;
    state.realtimeChannel = sb
      .channel(`project:${projectId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter }, () => scheduleRefresh(false))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, () => scheduleRefresh(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'thread_replies', filter }, () => scheduleRefresh(false))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'thread_replies' }, () => scheduleRefresh(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions', filter }, () => scheduleRefresh(false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attachments', filter }, () => scheduleRefresh(false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_members', filter }, () => scheduleRefresh(false))
      .subscribe();
  }

  async function openProject(projectId) {
    try {
      await Promise.all([loadProjectDetails(projectId), loadPrivateNotes(projectId), loadDiscussion(projectId)]);
      state.activeThreadMessageId = null;
      state.activeThreadReplies = [];
      state.showAllThreadsIndex = false;
      state.showPinnedDrawer = false;
      state.editingMessageId = null;
      state.editingReplyId = null;
      state.selectedMessageIds = [];
      state.pendingChatFiles = [];
      state.pendingThreadFiles = [];
      state.pendingNoteFiles = [];
      state.pendingEditNoteFiles = [];
      state.removedEditNoteAttIds = [];
      state.pendingNoteBundles = [];
      state.noteCaptureError = '';
      state.composerTags = [];
      state.editingNoteId = null;
      state.editingNoteTags = [];
      state.editingNoteBundles = [];
      state.noteFilterTag = 'all';
      state.notePinnedOnly = false;
      state.noteSearch = '';
      if (window.innerWidth <= 860 && state.layoutMode === 'split') state.layoutMode = 'notes';
      subscribeProjectRealtime(projectId);
      render();
      scrollMessagesToBottom();
    } catch (err) {
      toast(err.message || 'Could not open project');
    }
  }

  async function loadAllNotes() {
    state.allNotesLoading = true;
    try {
      const [notesRes, attsRes, settingsRes] = await Promise.all([
        sb
          .from('private_notes')
          .select('*')
          .eq('user_id', state.user.id)
          .order('pinned', { ascending: false })
          .order('updated_at', { ascending: false }),
        sb
          .from('attachments')
          .select('*')
          .eq('uploader_id', state.user.id)
          .order('created_at', { ascending: true }),
        sb
          .from('private_note_settings')
          .select('project_id, custom_tags')
          .eq('user_id', state.user.id),
      ]);
      if (notesRes.error) throw notesRes.error;

      const tagsByProj = {};
      if (!settingsRes.error && Array.isArray(settingsRes.data)) {
        for (const row of settingsRes.data) {
          if (row.project_id && Array.isArray(row.custom_tags)) {
            tagsByProj[row.project_id] = row.custom_tags;
          }
        }
      }
      state.allNoteTagsByProject = tagsByProj;

      const rawNoteAtts = (!attsRes.error ? attsRes.data || [] : []).filter((a) => Boolean(a.note_id));
      const hydrated = rawNoteAtts.length ? await hydrateAttachments(rawNoteAtts) : [];
      const attsByNote = new Map();
      for (const a of hydrated) {
        const raw = rawNoteAtts.find((x) => x.id === a.id);
        if (raw?.note_id) {
          if (!attsByNote.has(raw.note_id)) attsByNote.set(raw.note_id, []);
          attsByNote.get(raw.note_id).push(a);
        }
      }

      const activeById = new Map(state.projects.map((p) => [p.id, p]));
      if (
        !state.allNoteTargetProjectId ||
        (state.allNoteTargetProjectId !== GENERAL_NOTE_KEY && !activeById.has(state.allNoteTargetProjectId))
      ) {
        state.allNoteTargetProjectId = GENERAL_NOTE_KEY;
      }

      state.allNotes = (notesRes.data || []).map((n) => {
        const activeProj = n.project_id ? activeById.get(n.project_id) : null;
        const isGeneral = !n.project_id && (n.project_title || '').trim().toLowerCase() === 'general';
        const projectStatus = activeProj ? 'active' : isGeneral ? 'general' : n.project_id ? 'left' : 'deleted';
        const projectLabel = activeProj?.title || (isGeneral ? 'General' : n.project_title || (projectStatus === 'deleted' ? 'Deleted project' : 'Left project'));
        const projectKey = activeProj ? `proj:${activeProj.id}` : isGeneral ? 'general' : `ret:${projectStatus}:${projectLabel.toLowerCase()}`;
        return {
          id: n.id,
          projectId: n.project_id || null,
          projectLabel,
          projectStatus,
          projectKey,
          userId: n.user_id,
          title: n.title || '',
          content: n.content || '',
          tags: n.tags || [],
          messageBundles: normalizeNoteBundles(n.message_bundle),
          pinned: Boolean(n.pinned),
          attachments: attsByNote.get(n.id) || [],
          createdAt: n.created_at,
          updatedAt: n.updated_at,
        };
      });
    } catch (err) {
      toast(err.message || 'Could not load all notes');
    } finally {
      state.allNotesLoading = false;
    }
  }

  async function openAllNotesView() {
    state.landingView = 'all-notes';
    state.libraryActionMode = null;
    state.selectedProjectIds = [];
    state.editingAllNoteId = null;
    state.allNotesLoading = true;
    render();
    await loadProjects();
    await loadAllNotes();
    render();
  }

  async function closeProject() {
    unsubscribeRealtime();
    closeContextMenu();
    state.activeProject = null;
    state.activeThreadMessageId = null;
    state.showAllThreadsIndex = false;
    state.showPinnedDrawer = false;
    state.editingMessageId = null;
    state.editingReplyId = null;
    state.selectedMessageIds = [];
    state.pendingNoteFiles = [];
    state.pendingEditNoteFiles = [];
    state.removedEditNoteAttIds = [];
    state.pendingNoteBundles = [];
    state.noteCaptureError = '';
    state.editingNoteId = null;
    state.editingNoteTags = [];
    state.editingNoteBundles = [];
    await loadProjects();
    if (state.landingView === 'all-notes') {
      await loadAllNotes();
    }
    render();
  }

  // ---- Bootstrap ----
  async function init() {
    const cfg = getSupabaseConfig();
    if (!cfg) {
      state.configured = false;
      state.loading = false;
      render();
      return;
    }
    state.configured = true;
    sb = window.supabase.createClient(cfg.url, cfg.key);
    try {
      const { data: { session } } = await sb.auth.getSession();
      if (session?.user) {
        state.user = await loadMyProfile(session.user.id);
        if (state.user) await loadProjects();
      }
    } catch (err) {
      state.authError = err.message || 'Could not restore session.';
      state.user = null;
    }
    state.loading = false;
    render();
  }

  function render() {
    const app = document.getElementById('app');
    if (state.loading) {
      app.innerHTML = `<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;color:var(--ink-muted);">Loading Quokka…</div>`;
      return;
    }
    if (!state.configured) {
      app.innerHTML = renderSetupView();
      bindSetupEvents();
      return;
    }
    if (!state.user) {
      app.innerHTML = renderAuthView();
      bindAuthEvents();
      return;
    }
    if (!state.activeProject) {
      if (state.landingView === 'all-notes') {
        app.innerHTML = renderAllNotesView();
        bindAllNotesEvents();
        return;
      }
      app.innerHTML = renderLibraryView();
      bindLibraryEvents();
      return;
    }
    app.innerHTML = renderWorkspaceView();
    bindWorkspaceEvents();
  }

  const BRAND_LOGO_SRC = '/Quokka/quokka-logo.svg';
  const BRAND_WORDMARK_SRC = '/Quokka/quokka-wordmark.svg';

  function renderBrandMark(height = 32) {
    return `
      <div class="brand-mark">
        <img
          src="${BRAND_WORDMARK_SRC}"
          alt="Quokka"
          class="brand-wordmark-img"
          style="height:${height}px;"
          onerror="if(!this.dataset.triedRel){this.dataset.triedRel='1';this.src='./quokka-wordmark.svg';}else{this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='inline-flex';}"
        />
        <span class="brand-wordmark-fallback" style="display:none;">
          <span class="brand-icon" style="width:${height}px;height:${height}px;">${icons.book}</span>
          <span>Quokka</span>
        </span>
      </div>
    `;
  }

  // =========================================================================
  // SETUP VIEW (when config.js hasn't been filled in yet)
  // =========================================================================
  function renderSetupView() {
    return `
      <div class="auth-shell">
        <section class="auth-editorial">
          ${renderBrandMark(36)}
          <div class="auth-hero">
            <h1>Connect your free Supabase backend.</h1>
            <p>
              Quokka runs 100% statically on GitHub Pages while storing users,
              projects, private notes (随手记), threaded discussions, and image/PDF
              uploads securely in your own free Supabase project (1 GB Storage + Postgres).
            </p>
            <div class="pillars">
              <div class="pillar">
                <span class="pillar-num">01</span>
                <div><h3>Run <code>supabase/schema.sql</code></h3><p>Paste the included SQL file into Supabase SQL Editor to create all tables, RLS privacy policies, and the private storage bucket.</p></div>
              </div>
              <div class="pillar">
                <span class="pillar-num">02</span>
                <div><h3>Copy URL &amp; Anon Key</h3><p>Find them in Supabase Dashboard → Project Settings → API.</p></div>
              </div>
              <div class="pillar">
                <span class="pillar-num">03</span>
                <div><h3>Save in <code>config.js</code> for everyone</h3><p>Commit your URL &amp; anon key in <code>config.js</code> on GitHub Pages, or enter them right here to connect immediately.</p></div>
              </div>
            </div>
          </div>
          <div style="font-size:12px;color:var(--ink-muted);">Row-Level Security keeps every researcher's Private Notes invisible to everyone else.</div>
        </section>

        <section class="auth-panel-wrap">
          <div class="auth-card">
            <h2 style="font-family:var(--font-serif);font-size:24px;font-weight:500;margin:0 0 8px;">Connect Supabase Project</h2>
            <p style="font-size:13px;color:var(--ink-secondary);margin:0 0 20px;">Enter your Supabase credentials to connect this browser, or add them directly to <code class="mono">config.js</code>.</p>
            <form id="setup-form" class="auth-form">
              <div class="field">
                <label for="cfg-url">Supabase Project URL</label>
                <input id="cfg-url" class="input mono" placeholder="https://xxxxx.supabase.co" required />
              </div>
              <div class="field">
                <label for="cfg-key">Supabase Anon (Public) Key</label>
                <input id="cfg-key" class="input mono" placeholder="eyJhbGciOiJIUzI1NiIs..." required />
              </div>
              <button type="submit" class="btn btn-primary" style="width:100%;padding:10px;">Connect &amp; Continue</button>
            </form>
          </div>
        </section>
      </div>
    `;
  }

  function bindSetupEvents() {
    document.getElementById('setup-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const url = document.getElementById('cfg-url').value.trim();
      const key = document.getElementById('cfg-key').value.trim();
      if (!url || !key) return;
      localStorage.setItem(LOCAL_CFG_KEY, JSON.stringify({ url, key }));
      state.loading = true;
      render();
      await init();
    });
  }

  // =========================================================================
  // AUTH VIEW (Invite-Only — Accounts Created by Admin in Supabase)
  // =========================================================================
  function renderAuthView() {
    return `
      <div class="auth-shell">
        <section class="auth-editorial auth-editorial-signin">
          <div aria-hidden="true"></div>
          <div class="auth-hero">
            <div class="auth-hero-wordmark-wrap">
              <img
                src="${BRAND_WORDMARK_SRC}"
                alt="Quokka"
                class="auth-hero-wordmark"
                onerror="if(!this.dataset.triedRel){this.dataset.triedRel='1';this.src='./quokka-wordmark.svg';}else{this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='inline-flex';}"
              />
              <span class="brand-mark brand-wordmark-fallback" style="display:none;font-size:36px;">
                <span class="brand-icon" style="width:44px;height:44px;">${icons.book}</span>
                <span>Quokka</span>
              </span>
            </div>
            <h1>Where private research notes meet focused lab discussions.</h1>
          </div>
          <div style="font-size:12px;color:var(--ink-muted);">Invite-only academic workspace</div>
        </section>

        <section class="auth-panel-wrap">
          <div class="auth-card">
            <h2 style="font-family:var(--font-serif);font-size:24px;font-weight:500;margin:0 0 6px;">Sign In</h2>
            <p style="font-size:13px;color:var(--ink-secondary);margin:0 0 20px;">
              This workspace is invite-only. Sign in with the email and password provided by the workspace administrator.
            </p>

            ${state.authError ? `<div class="error-banner" style="margin-bottom:14px;">${esc(state.authError)}</div>` : ''}
            ${state.authNotice ? `<div style="margin-bottom:14px;padding:10px 12px;border-radius:6px;background:var(--accent-primary-soft);color:var(--accent-primary);font-size:12.5px;">${esc(state.authNotice)}</div>` : ''}

            <form id="login-form" class="auth-form">
              <div class="field">
                <label for="login-email">Email</label>
                <input id="login-email" type="email" class="input" placeholder="you@university.edu" value="${esc(state.loginEmail || '')}" required autocomplete="email" />
              </div>
              <div class="field">
                <label for="login-password">Password</label>
                <input id="login-password" type="password" class="input" placeholder="Enter your password" required autocomplete="current-password" />
              </div>
              <button type="submit" id="btn-login-submit" class="btn btn-primary" style="width:100%;padding:10px;">Sign In to Workspace</button>
            </form>

            <div style="margin-top:18px;padding-top:16px;border-top:1px solid var(--border-subtle);font-size:12px;color:var(--ink-muted);">
              Need an account? Contact the workspace admin to be added. Once signed in, you can set your display name and change your password in Account Settings.
            </div>
          </div>
        </section>
      </div>
    `;
  }

  function bindAuthEvents() {
    document.getElementById('login-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      state.authError = '';
      state.authNotice = '';
      const email = document.getElementById('login-email').value.trim();
      const password = document.getElementById('login-password').value;
      state.loginEmail = email;
      const submitBtn = document.getElementById('btn-login-submit');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Signing in…';
      }
      try {
        const { data, error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        state.user = await loadMyProfile(data.user.id);
        await loadProjects();
        toast(`Welcome back, ${state.user.name}`);
      } catch (err) {
        state.user = null;
        state.authError = err?.message || String(err) || 'Sign-in failed.';
      }
      render();
    });
  }

  // =========================================================================
  // PROJECT LIBRARY VIEW
  // =========================================================================
  function getFilteredProjects() {
    const q = state.projectSearch.trim().toLowerCase();
    return state.projects.filter((p) => {
      if (state.projectFilter === 'archived') {
        if (!p.archived) return false;
      } else {
        if (p.archived) return false;
        if (state.projectFilter === 'owned' && p.ownerId !== state.user.id) return false;
        if (state.projectFilter === 'shared' && p.ownerId === state.user.id) return false;
      }
      if (q) {
        const hay = `${p.title} ${p.description} ${p.tag} ${p.members.map((m) => `${m.name} ${m.userCode}`).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderLandingTopbar() {
    return `
      <header class="topbar">
        <div class="topbar-left">
          ${renderBrandMark(32)}
          <nav class="topbar-nav" aria-label="Main navigation">
            <button type="button" id="btn-nav-projects" class="topbar-nav-btn ${state.landingView === 'projects' ? 'active' : ''}">
              <span>Projects</span>
            </button>
            <button type="button" id="btn-nav-all-notes" class="topbar-nav-btn ${state.landingView === 'all-notes' ? 'active' : ''}">
              ${icons.lock} <span>All Notes</span>
            </button>
          </nav>
        </div>
        <div class="topbar-right">
          <button type="button" id="btn-copy-my-id" class="id-badge clickable" title="Click to copy your User ID so others can add you to projects">
            <span>My ID: <strong>${esc(state.user.userCode)}</strong></span>
            ${icons.copy}
          </button>
          <button type="button" id="btn-account-settings" class="user-pill" style="cursor:pointer;" title="Edit profile name, affiliation, or password">
            ${avatarHtml(state.user, 26)}
            <span class="user-pill-name">${esc(state.user.name)}</span>
          </button>
          <button type="button" id="btn-logout" class="btn btn-ghost btn-sm">
            ${icons.logout} <span>Sign Out</span>
          </button>
        </div>
      </header>
    `;
  }

  function renderLibraryView() {
    const list = getFilteredProjects();
    const activeCount = state.projects.filter((p) => !p.archived).length;
    const archivedCount = state.projects.filter((p) => p.archived).length;
    const inArchivedTab = state.projectFilter === 'archived';
    const mode = state.libraryActionMode;
    const selCount = state.selectedProjectIds.length;

    return `
      ${renderLandingTopbar()}

      <main class="library-container">
        <div class="library-header">
          <div>
            <h1>Research Projects</h1>
            <p class="library-subtitle">
              Each project pairs your private quick notes (随手记) with a shared threaded discussion.
            </p>
          </div>
          <div class="library-actions">
            <button type="button" id="btn-open-all-notes" class="btn btn-secondary">
              ${icons.lock} <span>All Notes</span>
            </button>
            <button type="button" id="btn-mode-archive" class="btn ${mode === 'archive' ? 'btn-primary' : 'btn-secondary'}">
              ${inArchivedTab ? icons.restore : icons.archive}
              <span>${inArchivedTab ? 'Restore' : 'Archive'}</span>
            </button>
            <button type="button" id="btn-mode-delete" class="btn ${mode === 'delete' ? 'btn-danger' : 'btn-secondary'}">
              ${icons.trash}
              <span>Delete</span>
            </button>
            <button type="button" id="btn-new-project" class="btn btn-primary">
              ${icons.plus} <span>New Project</span>
            </button>
          </div>
        </div>

        ${
          mode
            ? `
          <div class="bulk-action-bar ${mode === 'delete' ? 'danger' : ''}">
            <div style="font-size:13px;">
              ${
                mode === 'delete'
                  ? `<strong>Select projects to delete</strong> (only projects you own can be deleted — others can be left from each card) · <span>${selCount} selected</span>`
                  : `<strong>Select projects to ${inArchivedTab ? 'restore' : 'archive'}</strong> · <span>${selCount} selected</span>`
              }
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <button type="button" id="btn-bulk-cancel" class="btn btn-secondary btn-sm">Cancel</button>
              <button type="button" id="btn-bulk-confirm" class="btn ${mode === 'delete' ? 'btn-danger' : 'btn-primary'} btn-sm" ${selCount === 0 ? 'disabled style="opacity:0.5;cursor:not-allowed;"' : ''}>
                ${mode === 'delete' ? `Delete Selected (${selCount})` : `${inArchivedTab ? 'Restore' : 'Archive'} Selected (${selCount})`}
              </button>
            </div>
          </div>
        `
            : ''
        }

        <div class="library-controls">
          <div class="filter-tabs" role="tablist">
            <button type="button" class="filter-tab ${state.projectFilter === 'all' ? 'active' : ''}" data-pfilter="all">All Projects (${activeCount})</button>
            <button type="button" class="filter-tab ${state.projectFilter === 'owned' ? 'active' : ''}" data-pfilter="owned">Owned by Me</button>
            <button type="button" class="filter-tab ${state.projectFilter === 'shared' ? 'active' : ''}" data-pfilter="shared">Shared with Me</button>
            <button type="button" class="filter-tab ${state.projectFilter === 'archived' ? 'active' : ''}" data-pfilter="archived">Archived (${archivedCount})</button>
          </div>
          <div class="search-box">
            ${icons.search}
            <input id="project-search-input" class="input" placeholder="Search projects, owners, tags..." value="${esc(state.projectSearch)}" />
          </div>
        </div>

        ${
          list.length === 0
            ? `
          <div class="empty-state">
            <h3>${inArchivedTab ? 'No archived projects' : 'No projects here yet'}</h3>
            <p style="margin:0 0 18px;">
              ${
                inArchivedTab
                  ? 'Projects you archive will appear here and can be restored anytime.'
                  : `Start a new research project, or share your User ID (<strong class="mono">${esc(state.user.userCode)}</strong>) with a collaborator.`
              }
            </p>
            ${inArchivedTab ? '' : `<button type="button" id="btn-empty-new-project" class="btn btn-primary">${icons.plus} Create Your First Project</button>`}
          </div>
        `
            : `<div class="project-grid">${list.map(renderProjectCard).join('')}</div>`
        }
      </main>
    `;
  }

  function renderProjectCard(p) {
    const isShared = p.members.length > 1;
    const owner = p.members.find((m) => m.id === p.ownerId) || { id: p.ownerId, userCode: '', name: 'Owner', avatarColor: '#1F4E46' };
    const isMine = p.ownerId === state.user.id;
    const mode = state.libraryActionMode;
    const isSelected = state.selectedProjectIds.includes(p.id);
    const cannotSelect = mode === 'delete' && !isMine;
    const cardClasses = [
      'project-card',
      p.archived ? 'archived-card' : '',
      isSelected ? 'selected' : '',
      isSelected && mode === 'delete' ? 'delete-selected' : '',
      cannotSelect ? 'disabled-select' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return `
      <article class="${cardClasses}" data-open-project="${esc(p.id)}" data-owned="${isMine ? '1' : '0'}" tabindex="0" role="button">
        <div class="project-card-top">
          <div style="display:flex;align-items:center;gap:6px;">
            ${
              mode
                ? `<input type="checkbox" class="project-select-check" data-select-project="${esc(p.id)}" ${isSelected ? 'checked' : ''} ${cannotSelect ? 'disabled' : ''} aria-label="Select ${esc(p.title)}" />`
                : ''
            }
            <span class="tag-chip ${isShared ? 'shared' : ''}">${esc(p.tag)}</span>
            ${p.archived ? `<span class="id-badge">Archived</span>` : ''}
          </div>
          <div class="project-card-top-right">
            <span class="mono" style="font-size:11px;color:var(--ink-muted);">${esc(timeAgo(p.updatedAt))}</span>
            ${
              !mode
                ? `
              <div class="project-card-quick-actions">
                <button type="button" class="btn btn-icon" style="width:26px;height:26px;" data-quick-archive="${esc(p.id)}" title="${p.archived ? 'Restore project' : 'Archive project'}">
                  ${p.archived ? icons.restore : icons.archive}
                </button>
                ${
                  isMine
                    ? `<button type="button" class="btn btn-icon" style="width:26px;height:26px;color:var(--accent-danger);" data-quick-delete="${esc(p.id)}" title="Delete project">${icons.trash}</button>`
                    : `<button type="button" class="btn btn-icon" style="width:26px;height:26px;color:var(--ink-secondary);" data-quick-leave="${esc(p.id)}" title="Leave project (keep your private notes)">${icons.logout}</button>`
                }
              </div>
            `
                : ''
            }
          </div>
        </div>
        <h2 class="project-card-title">${esc(p.title)}</h2>
        <p class="project-card-desc">${esc(p.description || 'No description added yet.')}</p>
        <div class="project-card-owner">
          ${avatarHtml(owner, 18)}
          <span>Owner:</span>
          <span class="project-card-owner-name">${esc(owner.name)}${isMine ? ' (You)' : ''}</span>
          ${owner.userCode ? `<span class="project-card-owner-id">· ${esc(owner.userCode)}</span>` : ''}
        </div>
        <div class="project-card-footer">
          <div class="avatar-stack">
            ${p.members.slice(0, 4).map((m) => avatarHtml(m, 24)).join('')}
            ${p.members.length > 4 ? `<span class="id-badge" style="margin-left:4px;">+${p.members.length - 4}</span>` : ''}
          </div>
          <div class="project-stats">
            <span class="stat-item" title="Your private notes">${icons.lock} ${p.stats.myPrivateNotes}</span>
            <span class="stat-item" title="Discussion messages">${icons.thread} ${p.stats.messages}</span>
            <span class="stat-item" title="Active threads">${icons.branch} ${p.stats.threads}</span>
          </div>
        </div>
      </article>
    `;
  }

  async function setProjectsArchived(projectIds, archived) {
    if (!projectIds.length) return;
    const { error } = await sb
      .from('projects')
      .update({ archived, updated_at: new Date().toISOString() })
      .in('id', projectIds);
    if (error) {
      toast(error.message);
      return;
    }
    state.libraryActionMode = null;
    state.selectedProjectIds = [];
    await loadProjects();
    render();
    toast(
      archived
        ? `Archived ${projectIds.length === 1 ? 'project' : `${projectIds.length} projects`}`
        : `Restored ${projectIds.length === 1 ? 'project' : `${projectIds.length} projects`}`
    );
  }

  function openDeleteProjectsConfirmModal(projectsToDelete, { fromWorkspace = false } = {}) {
    if (!projectsToDelete.length) return;
    const single = projectsToDelete.length === 1;
    showModal(`
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>${single ? 'Delete Project?' : `Delete ${projectsToDelete.length} Projects?`}</h3>
          <button type="button" class="btn btn-icon" data-close-modal>${icons.close}</button>
        </div>
        <div class="modal-body">
          <p style="margin:0;font-size:13.5px;color:var(--ink-secondary);">
            This permanently deletes ${single ? `<strong>${esc(projectsToDelete[0].title)}</strong>` : `these ${projectsToDelete.length} projects`} along with all shared discussions, threads, and discussion attachments for everyone.
          </p>
          <div class="info-banner">
            Each member’s own <strong>Private Quick Notes</strong> (including attached images &amp; PDFs) will be kept in their <strong>All Notes</strong> section.
          </div>
          ${
            !single
              ? `<ul style="margin:0;padding-left:18px;font-size:13px;color:var(--ink-primary);">
                  ${projectsToDelete.map((p) => `<li>${esc(p.title)}</li>`).join('')}
                </ul>`
              : ''
          }
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
          <button type="button" id="btn-confirm-delete-projects" class="btn btn-danger">Permanently Delete</button>
        </div>
      </div>
    `);
    document.getElementById('btn-confirm-delete-projects')?.addEventListener('click', async () => {
      const ids = projectsToDelete.map((p) => p.id);
      const { error } = await sb.from('projects').delete().in('id', ids);
      if (error) {
        toast(error.message);
        return;
      }
      closeModal();
      state.libraryActionMode = null;
      state.selectedProjectIds = [];
      if (fromWorkspace) {
        toast('Project deleted — your private notes are kept in All Notes');
        await closeProject();
        return;
      }
      await loadProjects();
      render();
      toast(`Deleted ${ids.length === 1 ? 'project' : `${ids.length} projects`} — private notes kept in All Notes`);
    });
  }

  function openLeaveProjectConfirmModal(project, { fromWorkspace = false } = {}) {
    if (!project) return;
    showModal(`
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="Leave project">
        <div class="modal-header">
          <h3>Leave Project?</h3>
          <button type="button" class="btn btn-icon" data-close-modal>${icons.close}</button>
        </div>
        <div class="modal-body">
          <p style="margin:0;font-size:13.5px;color:var(--ink-secondary);">
            You are about to leave <strong>${esc(project.title)}</strong>. You will no longer see its shared discussion or threads unless the owner adds you again.
          </p>
          <div class="info-banner">
            Your <strong>Private Quick Notes</strong> from this project (and their attachments) will be safely retained in your <strong>All Notes</strong> section.
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
          <button type="button" id="btn-confirm-leave-project" class="btn btn-danger">Leave Project</button>
        </div>
      </div>
    `);
    document.getElementById('btn-confirm-leave-project')?.addEventListener('click', async () => {
      const { error } = await sb
        .from('project_members')
        .delete()
        .match({ project_id: project.id, user_id: state.user.id });
      if (error) {
        toast(error.message || 'Could not leave project');
        return;
      }
      closeModal();
      if (fromWorkspace) {
        toast('Left project — your private notes are kept in All Notes');
        await closeProject();
        return;
      }
      await loadProjects();
      render();
      toast('Left project — your private notes are kept in All Notes');
    });
  }

  // =========================================================================
  // ALL PRIVATE NOTES PAGE (across active, left, and deleted projects)
  // =========================================================================
  function getFilteredAllNotes() {
    const q = state.allNotesSearch.trim().toLowerCase();
    return state.allNotes.filter((n) => {
      if (state.allNotesPinnedOnly && !n.pinned) return false;
      if (state.allNotesProjectFilter === 'retained' && n.projectStatus !== 'left' && n.projectStatus !== 'deleted') return false;
      if (
        state.allNotesProjectFilter !== 'all' &&
        state.allNotesProjectFilter !== 'retained' &&
        n.projectKey !== state.allNotesProjectFilter
      ) {
        return false;
      }
      if (
        state.allNotesTagFilter !== 'all' &&
        !(n.tags || []).some((t) => t.toLowerCase() === state.allNotesTagFilter.toLowerCase())
      ) {
        return false;
      }
      if (
        q &&
        !(n.title || '').toLowerCase().includes(q) &&
        !(n.content || '').toLowerCase().includes(q) &&
        !(n.projectLabel || '').toLowerCase().includes(q) &&
        !(n.tags || []).some((t) => t.toLowerCase().includes(q)) &&
        !(n.attachments || []).some((a) => (a.filename || '').toLowerCase().includes(q)) &&
        !(n.messageBundles || []).some(
          (b) =>
            (b.label || '').toLowerCase().includes(q) ||
            (b.messages || []).some(
              (m) => (m.content || '').toLowerCase().includes(q) || (m.author?.name || '').toLowerCase().includes(q)
            )
        )
      ) {
        return false;
      }
      return true;
    });
  }

  function makeConversationLabel(messages, threadTitle = '') {
    const list = messages || [];
    const n = list.length;
    if (!n) return 'Saved chat';
    if (threadTitle) {
      const cleanTitle = threadTitle.replace(/[\[\]|]/g, '').trim().slice(0, 34);
      return `Thread: ${cleanTitle} (${n} ${n === 1 ? 'msg' : 'msgs'})`;
    }
    const first = list[0];
    const firstAuthor = (first.author?.name || 'Member').replace(/[\[\]|]/g, '').trim();
    const rawSnippet = getMessagePlainText(first.content).replace(/\s+/g, ' ').replace(/[\[\]|]/g, '').trim();
    const snippet = rawSnippet
      ? rawSnippet.length > 26
        ? `${rawSnippet.slice(0, 26)}…`
        : rawSnippet
      : first.attachments?.length
        ? first.attachments[0].filename
        : 'message';
    if (n === 1) {
      return `${firstAuthor}: "${snippet}"`;
    }
    const others = new Set(list.map((m) => m.author?.id || m.author?.name).filter(Boolean)).size - 1;
    const who = others > 0 ? `${firstAuthor} +${others}` : firstAuthor;
    return `${who} (${n} msgs) — ${snippet}`;
  }

  function normalizeNoteBundles(raw) {
    if (!Array.isArray(raw) || raw.length === 0) return [];
    // Multi-conversation format: [{ id, label, messages: [...] }, ...]
    if (raw[0] && Array.isArray(raw[0].messages)) {
      return raw
        .filter((b) => b && Array.isArray(b.messages) && b.messages.length > 0)
        .map((b, idx) => ({
          id: b.id || `c_${idx + 1}`,
          label: b.label || makeConversationLabel(b.messages),
          messages: b.messages,
        }));
    }
    // Legacy flat single-conversation format from v8: [{ id, content, author }, ...]
    return [
      {
        id: 'c_legacy',
        label: makeConversationLabel(raw),
        messages: raw,
      },
    ];
  }

  function renderNoteContentWithLinks(content, bundles, noteId, scope) {
    const list = bundles || [];
    const byId = new Map(list.map((b) => [b.id, b]));
    const linkedIds = new Set();
    const text = String(content || '');

    const makeLinkHtml = (conv, labelOverride) => {
      const label = labelOverride || conv.label || makeConversationLabel(conv.messages);
      const count = (conv.messages || []).length;
      return `<a href="#" class="note-chat-link" data-open-conv-note="${esc(noteId)}" data-open-conv-id="${esc(conv.id)}" data-open-conv-scope="${esc(scope)}" title="Click to open saved conversation (${count} ${count === 1 ? 'message' : 'messages'})">${icons.link}<span>${esc(label)}</span></a>`;
    };

    let contentHtml = '';
    if (text) {
      const tokenRe = /\[\[chat:([^|\]]+)(?:\|([^\]]*))?\]\]/g;
      let lastIdx = 0;
      let match;
      while ((match = tokenRe.exec(text)) !== null) {
        if (match.index > lastIdx) {
          contentHtml += renderTextWithLatex(text.slice(lastIdx, match.index));
        }
        const convId = match[1].trim();
        const customLabel = (match[2] || '').trim();
        const conv = byId.get(convId);
        if (conv) {
          linkedIds.add(conv.id);
          contentHtml += makeLinkHtml(conv, customLabel);
        } else {
          contentHtml += renderTextWithLatex(customLabel || match[0]);
        }
        lastIdx = tokenRe.lastIndex;
      }
      if (lastIdx < text.length) {
        contentHtml += renderTextWithLatex(text.slice(lastIdx));
      }
    }

    const unlinked = list.filter((b) => !linkedIds.has(b.id));
    const extraLinksHtml = unlinked.length
      ? `<div class="note-extra-links">${unlinked.map((b) => makeLinkHtml(b)).join('')}</div>`
      : '';

    return `
      ${contentHtml ? `<div class="note-content">${contentHtml}</div>` : ''}
      ${extraLinksHtml}
    `;
  }

  async function openNoteDigestModal({ title, projectLabel, bundle }) {
    if (!bundle || !bundle.length) return;
    const rawAtts = [];
    for (const m of bundle) {
      if (m.deleted) continue;
      for (const a of m.attachments || []) {
        if (a.storagePath) {
          rawAtts.push({
            id: a.id || `${m.id}_${a.filename}`,
            filename: a.filename,
            mime_type: a.mimeType,
            size_bytes: a.sizeBytes || 0,
            storage_path: a.storagePath,
          });
        }
      }
    }
    const hydrated = rawAtts.length ? await hydrateAttachments(rawAtts) : [];
    const hydratedByPath = new Map(hydrated.map((h) => [h.storagePath, h]));

    const hydratedMapById = new Map();
    const renderBundleAtts = (atts) => {
      if (!atts || !atts.length) return '';
      const resolved = atts
        .map((a) => {
          const hit = hydratedByPath.get(a.storagePath);
          if (!hit || !hit.url) return null;
          hydratedMapById.set(hit.id, hit);
          return hit;
        })
        .filter(Boolean);
      return renderAttachmentsHtml(resolved);
    };

    showModal(`
      <div class="modal-card digest-modal" role="dialog" aria-modal="true" aria-label="Saved conversation">
        <div class="modal-header">
          <div style="min-width:0;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <h3 style="font-size:18px;">${esc(title || 'Saved Conversation')}</h3>
              <span class="id-badge">${bundle.length} ${bundle.length === 1 ? 'message' : 'messages'}</span>
            </div>
            <div style="font-size:11.5px;color:var(--ink-muted);margin-top:2px;">
              Saved conversation${projectLabel ? ` · from “${esc(projectLabel)}”` : ''}
            </div>
          </div>
          <button type="button" class="btn btn-icon" data-close-modal>${icons.close}</button>
        </div>
        <div class="digest-modal-list">
          ${bundle
            .map(
              (m) => `
            <div class="digest-msg-item">
              ${avatarHtml(m.author || { name: 'Member', avatarColor: '#2B4C7E' }, 30)}
              <div class="message-body">
                <div class="message-meta">
                  <span class="message-author">${esc(m.author?.name || 'Member')}</span>
                  ${m.author?.userCode ? `<span class="message-author-id">${esc(m.author.userCode)}</span>` : ''}
                  <span class="message-time" title="${esc(formatFullDate(m.createdAt))}">${esc(formatFullDate(m.createdAt) || timeAgo(m.createdAt))}</span>
                </div>
                ${
                  m.deleted
                    ? `<div class="digest-msg-deleted">Message has been deleted</div>`
                    : renderMessageBodyHtml(m.content, m.editedAt, {
                        compact: true,
                        attachmentsHtml: renderBundleAtts(m.attachments),
                      })
                }
              </div>
            </div>
          `
            )
            .join('')}
        </div>
        <div class="modal-footer" style="justify-content:space-between;">
          <span style="font-size:11.5px;color:var(--ink-muted);">Retained privately — stays in All Notes even if left or deleted.</span>
          <button type="button" class="btn btn-primary btn-sm" data-close-modal>Close</button>
        </div>
      </div>
    `);

    document.getElementById('modal-root')?.querySelectorAll('[data-preview-att]').forEach((el) => {
      el.addEventListener('click', () => {
        const att = hydratedMapById.get(el.getAttribute('data-preview-att'));
        if (att) openAttachmentPreviewModal(att);
      });
    });
  }

  async function openConversationByRef(noteId, convId, scope) {
    let conv = null;
    let projectLabel = state.activeProject?.title || '';
    if (scope === 'pending') {
      conv = state.pendingNoteBundles.find((b) => b.id === convId);
    } else if (scope === 'edit') {
      conv = state.editingNoteBundles.find((b) => b.id === convId);
    } else if (noteId) {
      const list = scope === 'all-notes' ? state.allNotes : state.notes;
      const note = list.find((n) => n.id === noteId);
      if (scope === 'all-notes') projectLabel = note?.projectLabel || '';
      try {
        const { data } = await sb.from('private_notes').select('message_bundle').eq('id', noteId).maybeSingle();
        if (data && note) {
          note.messageBundles = normalizeNoteBundles(data.message_bundle);
        }
      } catch {}
      conv = (note?.messageBundles || []).find((b) => b.id === convId);
    }
    if (conv && conv.messages?.length) {
      openNoteDigestModal({
        title: conv.label || 'Saved Conversation',
        projectLabel,
        bundle: conv.messages,
      });
    }
  }

  function snapshotRawMessage(m) {
    return {
      id: m.id,
      content: m.content || '',
      createdAt: m.createdAt,
      editedAt: m.editedAt || null,
      author: {
        id: m.author.id,
        name: m.author.name,
        userCode: m.author.userCode || '',
        avatarColor: m.author.avatarColor || '#1F4E46',
      },
      attachments: (m.attachments || []).map((a) => ({
        id: a.id,
        filename: a.filename,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes || 0,
        storagePath: a.storagePath || '',
      })),
    };
  }

  function buildMessageSnapshots(msgIds) {
    const idSet = new Set(msgIds || []);
    return state.messages.filter((m) => idSet.has(m.id)).map(snapshotRawMessage);
  }

  async function freezeBundlesAttachments(bundles) {
    if (!bundles || !bundles.length || !state.activeProject) return [];
    const privatePrefix = `${state.activeProject.id}/private/${state.user.id}/`;
    const out = [];
    for (const b of bundles) {
      const nextMsgs = [];
      for (const m of b.messages || []) {
        const nextAtts = [];
        for (const a of m.attachments || []) {
          let finalPath = a.storagePath || '';
          if (finalPath && !finalPath.startsWith(privatePrefix)) {
            try {
              const safeName = (a.filename || 'file').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
              const privatePath = `${privatePrefix}${crypto.randomUUID()}_${safeName}`;
              const { error: cpErr } = await sb.storage.from('project-attachments').copy(finalPath, privatePath);
              if (!cpErr) finalPath = privatePath;
            } catch {}
          }
          nextAtts.push({ ...a, storagePath: finalPath });
        }
        nextMsgs.push({ ...m, attachments: nextAtts });
      }
      out.push({ id: b.id, label: b.label, messages: nextMsgs });
    }
    return out;
  }

  function collectPrivatePathsFromNote(note) {
    const paths = [];
    for (const a of note?.attachments || []) {
      if (a.storagePath && a.storagePath.includes(`/private/${state.user.id}/`)) paths.push(a.storagePath);
    }
    for (const b of note?.messageBundles || []) {
      for (const m of b.messages || []) {
        for (const a of m.attachments || []) {
          if (a.storagePath && a.storagePath.includes(`/private/${state.user.id}/`)) paths.push(a.storagePath);
        }
      }
    }
    return paths;
  }

  function insertTokenAtCursor(text, token, startPos, endPos) {
    const str = String(text || '');
    const s = typeof startPos === 'number' ? startPos : str.length;
    const e = typeof endPos === 'number' ? endPos : s;
    const before = str.slice(0, s);
    const after = str.slice(e);
    const needLeadSpace = before.length > 0 && !/[\s\n]$/.test(before);
    const needTrailSpace = after.length > 0 && !/^[\s\n]/.test(after);
    const inserted = `${needLeadSpace ? ' ' : ''}${token}${needTrailSpace ? ' ' : ''}`;
    return {
      value: before + inserted + after,
      caret: before.length + inserted.length,
    };
  }

  function stageConversationToNote(snapshots, { threadTitle = '' } = {}) {
    if (!snapshots || !snapshots.length) return;
    const conv = {
      id: `c_${Math.random().toString(36).slice(2, 8)}`,
      label: makeConversationLabel(snapshots, threadTitle),
      messages: snapshots,
    };
    const token = `[[chat:${conv.id}|${conv.label}]]`;

    // If the user is currently editing an existing note, append the hyperlink directly into that note!
    if (state.editingNoteId) {
      const editId = state.editingNoteId;
      const tEl = document.getElementById(`edit-note-title-${editId}`);
      const bEl = document.getElementById(`edit-note-textarea-${editId}`);
      const prevTitle = tEl?.value || '';
      const prevBody = bEl?.value || '';
      const inserted = insertTokenAtCursor(prevBody, token, bEl?.selectionStart, bEl?.selectionEnd);
      state.editingNoteBundles = [...state.editingNoteBundles, conv];
      state.selectedMessageIds = [];
      if (state.layoutMode === 'discussion') {
        state.layoutMode = 'split';
        render();
      } else {
        renderPrivatePane();
        renderDiscussionPane();
      }
      const nextT = document.getElementById(`edit-note-title-${editId}`);
      const nextB = document.getElementById(`edit-note-textarea-${editId}`);
      if (nextT) nextT.value = prevTitle;
      if (nextB) {
        nextB.value = inserted.value;
        nextB.focus();
        nextB.setSelectionRange(inserted.caret, inserted.caret);
      }
      toast(`Inserted link (${snapshots.length} ${snapshots.length === 1 ? 'msg' : 'msgs'}) into note editor`);
      return;
    }

    const tEl = document.getElementById('quick-note-title-input');
    const bEl = document.getElementById('quick-note-input');
    const prevTitle = tEl?.value || '';
    const prevBody = bEl?.value || '';
    const inserted = insertTokenAtCursor(prevBody, token, bEl?.selectionStart, bEl?.selectionEnd);
    state.pendingNoteBundles = [...state.pendingNoteBundles, conv];
    state.noteCaptureError = '';
    state.selectedMessageIds = [];
    if (state.layoutMode === 'discussion') {
      state.layoutMode = 'split';
      render();
    } else {
      renderPrivatePane();
      renderDiscussionPane();
    }
    const nextT = document.getElementById('quick-note-title-input');
    const nextB = document.getElementById('quick-note-input');
    if (nextT) nextT.value = prevTitle;
    if (nextB) {
      nextB.value = inserted.value;
      nextB.focus();
      nextB.setSelectionRange(inserted.caret, inserted.caret);
    }
    toast(
      `Inserted conversation link (${snapshots.length} ${snapshots.length === 1 ? 'msg' : 'msgs'}) — add more or click Add New Note`
    );
  }

  function stageMessagesToNoteComposer(msgIds) {
    const snapshots = buildMessageSnapshots(msgIds);
    stageConversationToNote(snapshots);
  }

  function closeContextMenu() {
    document.getElementById('msg-context-menu')?.remove();
  }

  function renderAllNoteCard(n) {
    const isEditing = state.editingAllNoteId === n.id;
    const statusLabel = n.projectStatus === 'deleted' ? 'Deleted project' : n.projectStatus === 'left' ? 'Left project' : '';
    return `
      <article class="note-card ${n.pinned ? 'pinned' : ''}" data-all-note-id="${esc(n.id)}">
        <div class="all-note-project-row">
          ${
            n.projectStatus === 'active'
              ? `<button type="button" class="all-note-project-pill clickable" data-open-note-project="${esc(n.projectId)}" title="Open project ${esc(n.projectLabel)}">
                  ${icons.book} <span>${esc(n.projectLabel)}</span> →
                </button>`
              : n.projectStatus === 'general'
                ? `<button type="button" class="all-note-project-pill general clickable" data-filter-general-notes title="Filter by General notes">
                    <span>General</span>
                  </button>`
                : `<span class="all-note-project-pill retained" title="Retained note from ${esc(n.projectLabel)}">
                    ${icons.book} <span>${esc(n.projectLabel)}</span>
                  </span>`
          }
          ${statusLabel ? `<span class="all-note-status-tag">${esc(statusLabel)}</span>` : ''}
        </div>

        <div class="note-card-header">
          <span class="note-timestamp">
            ${n.pinned ? `<span class="pin-badge">Pinned</span> · ` : ''}${esc(timeAgo(n.updatedAt))}
          </span>
          <div class="note-actions">
            <button type="button" class="btn btn-icon" data-all-pin-note="${esc(n.id)}" title="${n.pinned ? 'Unpin' : 'Pin'}">${icons.pin}</button>
            <button type="button" class="btn btn-icon" data-all-edit-note="${esc(n.id)}" title="Edit note">${icons.edit}</button>
            <button type="button" class="btn btn-icon" data-all-delete-note="${esc(n.id)}" title="Delete note">${icons.trash}</button>
          </div>
        </div>

        ${
          isEditing
            ? `
          <div class="note-edit-area">
            <input id="all-edit-title-${esc(n.id)}" class="input" placeholder="Note title (optional)…" value="${esc(n.title || '')}" style="font-weight:600;" />
            <textarea id="all-edit-body-${esc(n.id)}" class="textarea">${esc(n.content)}</textarea>
            <div style="display:flex;gap:8px;justify-content:flex-end;">
              <button type="button" class="btn btn-secondary btn-sm" data-all-cancel-edit>Cancel</button>
              <button type="button" class="btn btn-primary btn-sm" data-all-save-edit="${esc(n.id)}">Save Changes</button>
            </div>
          </div>
        `
            : `
          ${n.title ? `<h3 class="note-title">${renderTextWithLatex(n.title)}</h3>` : ''}
          ${renderNoteContentWithLinks(n.content, n.messageBundles, n.id, 'all-notes')}
          ${renderAttachmentsHtml(n.attachments)}
          ${n.tags && n.tags.length ? `<div class="note-card-tags">${n.tags.map((t) => `<button type="button" class="note-tag note-tag-clickable" data-all-note-tag="${esc(t)}" title="Filter by #${esc(t)}">#${esc(t)}</button>`).join('')}</div>` : ''}
        `
        }
      </article>
    `;
  }

  function renderAllNotesComposerHtml() {
    const activeProjects = (state.projects || []).filter((p) => !p.archived);
    const archivedProjects = (state.projects || []).filter((p) => p.archived);
    const allMemberProjects = [...activeProjects, ...archivedProjects];

    const isValidTarget =
      state.allNoteTargetProjectId === GENERAL_NOTE_KEY ||
      allMemberProjects.some((p) => p.id === state.allNoteTargetProjectId);
    const selectedTarget = isValidTarget ? state.allNoteTargetProjectId : GENERAL_NOTE_KEY;
    const isGeneralSelected = selectedTarget === GENERAL_NOTE_KEY;

    const generalUsedTags = state.allNotes
      .filter((n) => n.projectStatus === 'general')
      .flatMap((n) => n.tags || []);
    const baseTags = isGeneralSelected
      ? getUniqueTags([...QUICK_TAGS, ...generalUsedTags])
      : state.allNoteTagsByProject[selectedTarget] || QUICK_TAGS;
    const composerPalette = getUniqueTags([...baseTags, ...state.allNoteComposerTags]);

    return `
      <section id="all-notes-composer-box" class="all-notes-composer" data-drop-hint="Drop image or PDF to attach to this Private Note" aria-label="Create a private note">
        <div class="all-notes-composer-top">
          <div class="all-notes-composer-label">
            <span>New Private Note</span>
            <span class="privacy-pill">${icons.lock} Only visible to you</span>
          </div>
          <label class="all-notes-composer-project-pick" for="all-note-target-project">
            <span>Label / Project</span>
            <select id="all-note-target-project" class="select" aria-label="Select General or a project for this note">
              <option value="${GENERAL_NOTE_KEY}" ${isGeneralSelected ? 'selected' : ''}>General (No project)</option>
              ${
                activeProjects.length
                  ? `<optgroup label="Projects">
                      ${activeProjects
                        .map(
                          (p) =>
                            `<option value="${esc(p.id)}" ${p.id === selectedTarget ? 'selected' : ''}>${esc(p.title)}</option>`
                        )
                        .join('')}
                    </optgroup>`
                  : ''
              }
              ${
                archivedProjects.length
                  ? `<optgroup label="Archived Projects">
                      ${archivedProjects
                        .map(
                          (p) =>
                            `<option value="${esc(p.id)}" ${p.id === selectedTarget ? 'selected' : ''}>${esc(p.title)} (Archived)</option>`
                        )
                        .join('')}
                    </optgroup>`
                  : ''
              }
            </select>
          </label>
        </div>

        <div class="all-notes-composer-body">
          <input id="all-note-title-input" class="quick-note-title-input" placeholder="Note title (optional)…" />
          <textarea id="all-note-body-input" placeholder="Jot random thoughts or project notes ($LaTeX$ supported), paste a screenshot, or drag &amp; drop images/PDFs… (⌘/Ctrl + Enter)"></textarea>
          ${
            state.allNoteCaptureError
              ? `<div class="quick-capture-error">
                  <span>${esc(state.allNoteCaptureError)}</span>
                  <button type="button" id="btn-dismiss-all-note-err" class="btn btn-icon" style="width:20px;height:20px;color:var(--accent-danger);">${icons.close}</button>
                </div>`
              : ''
          }
          ${state.allNotePendingFiles.length ? `<div class="quick-capture-pending">${renderPendingFilesHtml(state.allNotePendingFiles, 'all-note')}</div>` : ''}
          <div class="quick-capture-footer">
            <div class="tag-selector">
              ${composerPalette
                .map(
                  (t) =>
                    `<button type="button" class="tag-toggle ${state.allNoteComposerTags.includes(t) ? 'active' : ''}" data-all-composer-tag="${esc(t)}">#${esc(t)}</button>`
                )
                .join('')}
              <span class="custom-tag-inline" title="Add a custom #tag">
                <span class="custom-tag-hash">#</span>
                <input id="all-note-custom-tag-input" class="custom-tag-input" placeholder="add tag" maxlength="28" />
                <button type="button" id="btn-add-all-note-custom-tag" class="custom-tag-add-btn" title="Add #tag">+</button>
              </span>
            </div>
            <div class="quick-capture-actions">
              <input id="all-note-file-input" type="file" accept="image/png,image/jpeg,image/gif,image/webp,application/pdf" multiple hidden />
              <button type="button" id="btn-attach-all-note" class="btn btn-icon" title="Attach image or PDF (private, up to 10 MB)">${icons.paperclip}</button>
              <button type="button" id="btn-create-all-note" class="btn btn-primary btn-sm" ${state.uploadingNote ? 'disabled' : ''}>
                ${icons.plus} ${state.uploadingNote ? 'Saving…' : 'Add New Note'}
              </button>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderAllNotesView() {
    const filtered = getFilteredAllNotes();
    const retainedCount = state.allNotes.filter((n) => n.projectStatus === 'left' || n.projectStatus === 'deleted').length;
    const allTags = getUniqueTags(state.allNotes.flatMap((n) => n.tags || []));

    const projectBuckets = new Map();
    for (const n of state.allNotes) {
      if (!projectBuckets.has(n.projectKey)) {
        projectBuckets.set(n.projectKey, {
          key: n.projectKey,
          label: n.projectLabel,
          status: n.projectStatus,
          count: 0,
        });
      }
      projectBuckets.get(n.projectKey).count += 1;
    }
    const statusOrder = { general: 0, active: 1, left: 2, deleted: 3 };
    const bucketList = Array.from(projectBuckets.values()).sort((a, b) => {
      const oa = statusOrder[a.status] ?? 9;
      const ob = statusOrder[b.status] ?? 9;
      if (oa !== ob) return oa - ob;
      return a.label.localeCompare(b.label);
    });

    return `
      ${renderLandingTopbar()}

      <main class="library-container">
        <div class="library-header">
          <div>
            <h1>All Private Notes <span style="font-weight:400;color:var(--ink-muted);">· 随手记</span></h1>
            <p class="library-subtitle">
              Jot random thoughts under <strong>General</strong> or add notes directly to any project — including notes retained from projects you left or deleted.
            </p>
          </div>
          <div class="library-actions">
            <button type="button" id="btn-back-to-projects-list" class="btn btn-secondary">
              ${icons.back} <span>Back to Projects</span>
            </button>
          </div>
        </div>

        ${renderAllNotesComposerHtml()}

        <div class="all-notes-controls">
          <div class="all-notes-filters-left">
            <select id="all-notes-project-select" class="select all-notes-project-select" aria-label="Filter notes by project or General">
              <option value="all" ${state.allNotesProjectFilter === 'all' ? 'selected' : ''}>All Notes (${state.allNotes.length})</option>
              ${
                retainedCount > 0
                  ? `<option value="retained" ${state.allNotesProjectFilter === 'retained' ? 'selected' : ''}>Retained from Left / Deleted Projects (${retainedCount})</option>`
                  : ''
              }
              ${bucketList
                .map((b) => {
                  const suffix = b.status === 'deleted' ? ' · Deleted' : b.status === 'left' ? ' · Left' : '';
                  return `<option value="${esc(b.key)}" ${state.allNotesProjectFilter === b.key ? 'selected' : ''}>${esc(b.label)}${suffix} (${b.count})</option>`;
                })
                .join('')}
            </select>
            <button type="button" id="btn-all-notes-pinned" class="tag-toggle ${state.allNotesPinnedOnly ? 'active' : ''}" style="padding:7px 12px;font-size:12px;">
              Pinned Only
            </button>
          </div>
          <div class="search-box">
            ${icons.search}
            <input id="all-notes-search-input" class="input" placeholder="Search notes, projects, #tags..." value="${esc(state.allNotesSearch)}" />
          </div>
        </div>

        ${
          allTags.length
            ? `
          <div class="all-notes-tags-row">
            <button type="button" class="tag-toggle ${state.allNotesTagFilter === 'all' ? 'active' : ''}" data-all-note-tag="all">All Tags</button>
            ${allTags.map((t) => `<button type="button" class="tag-toggle ${state.allNotesTagFilter.toLowerCase() === t.toLowerCase() ? 'active' : ''}" data-all-note-tag="${esc(t)}">#${esc(t)}</button>`).join('')}
          </div>
        `
            : ''
        }

        ${
          state.allNotesLoading
            ? `<div class="empty-state"><h3>Loading your private notes…</h3></div>`
            : filtered.length === 0
              ? `
            <div class="empty-state">
              <h3>${state.allNotes.length === 0 ? 'No private notes yet' : 'No notes match your filters'}</h3>
              <p style="margin:0 0 18px;">
                ${
                  state.allNotes.length === 0
                    ? 'Use the composer above to add your first Private Note into any project, or open a project workspace.'
                    : 'Try clearing your search, tag, or project filter.'
                }
              </p>
              ${
                state.allNotes.length === 0
                  ? `<button type="button" id="btn-empty-go-projects" class="btn btn-primary">Browse Research Projects</button>`
                  : `<button type="button" id="btn-clear-all-notes-filters" class="btn btn-secondary">Clear Filters</button>`
              }
            </div>
          `
              : `<div class="all-notes-grid">${filtered.map(renderAllNoteCard).join('')}</div>`
        }
      </main>
    `;
  }

  function bindLandingTopbarEvents() {
    document.getElementById('btn-nav-projects')?.addEventListener('click', () => {
      state.landingView = 'projects';
      render();
    });
    document.getElementById('btn-nav-all-notes')?.addEventListener('click', openAllNotesView);
    document.getElementById('btn-copy-my-id')?.addEventListener('click', () => copyText(state.user.userCode, 'Copied User ID'));
    document.getElementById('btn-account-settings')?.addEventListener('click', openAccountSettingsModal);
    document.getElementById('btn-logout')?.addEventListener('click', handleLogout);
  }

  function bindAllNotesEvents() {
    bindLandingTopbarEvents();

    const preserveAllNoteComposerRender = () => {
      const prevTitle = document.getElementById('all-note-title-input')?.value || '';
      const prevBody = document.getElementById('all-note-body-input')?.value || '';
      render();
      const nextTitle = document.getElementById('all-note-title-input');
      const nextBody = document.getElementById('all-note-body-input');
      if (nextTitle) nextTitle.value = prevTitle;
      if (nextBody) nextBody.value = prevBody;
    };

    const goProjects = () => {
      state.landingView = 'projects';
      render();
    };
    document.getElementById('btn-back-to-projects-list')?.addEventListener('click', goProjects);
    document.getElementById('btn-empty-go-projects')?.addEventListener('click', goProjects);
    document.getElementById('btn-all-notes-new-project')?.addEventListener('click', openNewProjectModal);

    // ---- All Notes Quick Composer ----
    const composerBox = document.getElementById('all-notes-composer-box');
    if (composerBox) bindFileDropZone(composerBox, 'all-note');

    const targetProjSelect = document.getElementById('all-note-target-project');
    targetProjSelect?.addEventListener('change', (e) => {
      state.allNoteTargetProjectId = e.target.value;
      state.allNoteComposerTags = [];
      preserveAllNoteComposerRender();
    });

    const allTitleInput = document.getElementById('all-note-title-input');
    const allBodyInput = document.getElementById('all-note-body-input');
    const onAllNotePaste = (e) => {
      const files = Array.from(e.clipboardData?.files || []);
      if (files.length) {
        e.preventDefault();
        queueFiles(files, 'all-note');
      }
    };
    allTitleInput?.addEventListener('paste', onAllNotePaste);
    allBodyInput?.addEventListener('paste', onAllNotePaste);

    const allNoteFileInput = document.getElementById('all-note-file-input');
    document.getElementById('btn-attach-all-note')?.addEventListener('click', () => allNoteFileInput?.click());
    allNoteFileInput?.addEventListener('change', (e) => queueFiles(e.target.files, 'all-note'));

    document.querySelectorAll('[data-remove-pending][data-pending-scope="all-note"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-remove-pending');
        state.allNotePendingFiles = state.allNotePendingFiles.filter((a) => a.tempId !== id);
        preserveAllNoteComposerRender();
      });
    });

    document.getElementById('btn-dismiss-all-note-err')?.addEventListener('click', () => {
      state.allNoteCaptureError = '';
      preserveAllNoteComposerRender();
    });

    document.querySelectorAll('[data-all-composer-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tag = btn.getAttribute('data-all-composer-tag');
        state.allNoteComposerTags = state.allNoteComposerTags.includes(tag)
          ? state.allNoteComposerTags.filter((t) => t !== tag)
          : [...state.allNoteComposerTags, tag];
        preserveAllNoteComposerRender();
      });
    });

    const addCustomAllNoteTag = async () => {
      const input = document.getElementById('all-note-custom-tag-input');
      const cleaned = normalizeNoteTag(input?.value || '');
      const targetVal = document.getElementById('all-note-target-project')?.value || state.allNoteTargetProjectId || GENERAL_NOTE_KEY;
      if (!cleaned) return;
      const isGeneral = targetVal === GENERAL_NOTE_KEY;
      if (isGeneral) {
        if (!state.allNoteComposerTags.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
          state.allNoteComposerTags = [...state.allNoteComposerTags, cleaned];
        }
        preserveAllNoteComposerRender();
        toast(`Selected #${cleaned}`);
        return;
      }
      const projTags = state.allNoteTagsByProject[targetVal] || [...QUICK_TAGS];
      const existing = projTags.find((t) => t.toLowerCase() === cleaned.toLowerCase());
      const finalTag = existing || cleaned;
      if (!existing) {
        const nextTags = [...projTags, finalTag];
        await saveProjectNoteTags(targetVal, nextTags);
        state.allNoteTagsByProject = { ...state.allNoteTagsByProject, [targetVal]: nextTags };
      }
      if (!state.allNoteComposerTags.some((t) => t.toLowerCase() === finalTag.toLowerCase())) {
        state.allNoteComposerTags = [...state.allNoteComposerTags, finalTag];
      }
      preserveAllNoteComposerRender();
      toast(existing ? `Selected #${finalTag}` : `Added #${finalTag} to project`);
    };

    document.getElementById('btn-add-all-note-custom-tag')?.addEventListener('click', addCustomAllNoteTag);
    document.getElementById('all-note-custom-tag-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addCustomAllNoteTag();
      }
    });

    const createAllNote = async () => {
      if (state.uploadingNote) return;
      const targetVal = document.getElementById('all-note-target-project')?.value || state.allNoteTargetProjectId || GENERAL_NOTE_KEY;
      const isGeneral = targetVal === GENERAL_NOTE_KEY;
      const curTitleEl = document.getElementById('all-note-title-input');
      const curBodyEl = document.getElementById('all-note-body-input');
      const btn = document.getElementById('btn-create-all-note');
      const title = curTitleEl?.value.trim() || '';
      const content = curBodyEl?.value.trim() || '';
      const queued = [...state.allNotePendingFiles];
      const tagsToSave = [...state.allNoteComposerTags];

      if (!title && !content && !queued.length) {
        toast('Write a note or attach an image/PDF first.');
        curBodyEl?.focus();
        return;
      }

      state.allNoteTargetProjectId = targetVal;
      state.uploadingNote = true;
      state.allNoteCaptureError = '';
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = `${icons.plus} Saving…`;
      }

      try {
        const proj = isGeneral ? null : state.projects.find((p) => p.id === targetVal);
        const { data: inserted, error } = await sb
          .from('private_notes')
          .insert({
            project_id: isGeneral ? null : targetVal,
            project_title: isGeneral ? 'General' : (proj?.title || ''),
            user_id: state.user.id,
            title,
            content,
            tags: tagsToSave,
            pinned: false,
          })
          .select('id')
          .single();
        if (error) throw error;

        if (queued.length) {
          await uploadQueuedAttachments(queued, { noteId: inserted.id, projectId: isGeneral ? null : targetVal });
        }

        state.allNotePendingFiles = [];
        state.allNoteComposerTags = [];
        state.allNoteCaptureError = '';
        await Promise.all([loadProjects(), loadAllNotes()]);
        state.uploadingNote = false;
        render();
        document.getElementById('all-note-title-input')?.focus();
        toast(isGeneral ? 'Private note added to General' : proj ? `Private note added to "${proj.title}"` : 'Private note saved');
      } catch (err) {
        state.uploadingNote = false;
        state.allNoteCaptureError = err?.message || 'Could not save private note.';
        toast(state.allNoteCaptureError);
        preserveAllNoteComposerRender();
      }
    };

    document.getElementById('btn-create-all-note')?.addEventListener('click', createAllNote);
    allTitleInput?.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); createAllNote(); }
      else if (e.key === 'Enter') { e.preventDefault(); allBodyInput?.focus(); }
    });
    allBodyInput?.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); createAllNote(); }
    });

    document.getElementById('btn-clear-all-notes-filters')?.addEventListener('click', () => {
      state.allNotesProjectFilter = 'all';
      state.allNotesTagFilter = 'all';
      state.allNotesPinnedOnly = false;
      state.allNotesSearch = '';
      render();
    });

    document.getElementById('all-notes-project-select')?.addEventListener('change', (e) => {
      state.allNotesProjectFilter = e.target.value;
      const hasDraft =
        (document.getElementById('all-note-title-input')?.value || '').trim() ||
        (document.getElementById('all-note-body-input')?.value || '').trim();
      if (!hasDraft) {
        if (e.target.value === 'general') {
          state.allNoteTargetProjectId = GENERAL_NOTE_KEY;
        } else if (e.target.value.startsWith('proj:')) {
          const filteredProjId = e.target.value.slice(5);
          if (state.projects.some((p) => p.id === filteredProjId)) {
            state.allNoteTargetProjectId = filteredProjId;
          }
        }
      }
      preserveAllNoteComposerRender();
    });

    document.getElementById('btn-all-notes-pinned')?.addEventListener('click', () => {
      state.allNotesPinnedOnly = !state.allNotesPinnedOnly;
      preserveAllNoteComposerRender();
    });

    document.querySelectorAll('[data-all-note-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.allNotesTagFilter = btn.getAttribute('data-all-note-tag');
        preserveAllNoteComposerRender();
      });
    });

    document.querySelectorAll('[data-filter-general-notes]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.allNotesProjectFilter = 'general';
        preserveAllNoteComposerRender();
      });
    });

    const searchInput = document.getElementById('all-notes-search-input');
    searchInput?.addEventListener('input', (e) => {
      state.allNotesSearch = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const next = document.getElementById('all-notes-search-input');
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    });

    document.querySelectorAll('[data-open-note-project]').forEach((btn) => {
      btn.addEventListener('click', () => openProject(btn.getAttribute('data-open-note-project')));
    });

    document.querySelectorAll('[data-preview-att]').forEach((el) => {
      el.addEventListener('click', () => {
        const att = findAttachmentById(el.getAttribute('data-preview-att'));
        if (att) openAttachmentPreviewModal(att);
      });
    });

    document.querySelectorAll('[data-open-conv-id]').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        openConversationByRef(
          link.getAttribute('data-open-conv-note'),
          link.getAttribute('data-open-conv-id'),
          link.getAttribute('data-open-conv-scope') || 'all-notes'
        );
      });
    });

    document.querySelectorAll('[data-all-pin-note]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-all-pin-note');
        const note = state.allNotes.find((n) => n.id === id);
        if (!note) return;
        const { error } = await sb
          .from('private_notes')
          .update({ pinned: !note.pinned, updated_at: new Date().toISOString() })
          .eq('id', id);
        if (error) return toast(error.message);
        await loadAllNotes();
        render();
      });
    });

    document.querySelectorAll('[data-all-edit-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.editingAllNoteId = btn.getAttribute('data-all-edit-note');
        render();
        document.getElementById(`all-edit-title-${state.editingAllNoteId}`)?.focus();
      });
    });

    document.querySelectorAll('[data-all-cancel-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.editingAllNoteId = null;
        render();
      });
    });

    document.querySelectorAll('[data-all-save-edit]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-all-save-edit');
        const note = state.allNotes.find((n) => n.id === id);
        const title = document.getElementById(`all-edit-title-${id}`)?.value.trim() || '';
        const content = document.getElementById(`all-edit-body-${id}`)?.value.trim() || '';
        if (!title && !content && !(note?.attachments || []).length && !(note?.messageBundles || []).length) {
          toast('Note cannot be completely empty.');
          return;
        }
        const { error } = await sb
          .from('private_notes')
          .update({ title, content, updated_at: new Date().toISOString() })
          .eq('id', id);
        if (error) return toast(error.message);
        state.editingAllNoteId = null;
        await loadAllNotes();
        render();
        toast('Private note updated');
      });
    });

    document.querySelectorAll('[data-all-delete-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-all-delete-note');
        const note = state.allNotes.find((n) => n.id === id);
        if (note) openDeleteNoteConfirmModal(note, { scope: 'all-notes' });
      });
    });
  }

  function bindLibraryEvents() {
    bindLandingTopbarEvents();
    document.getElementById('btn-open-all-notes')?.addEventListener('click', openAllNotesView);
    document.getElementById('btn-new-project')?.addEventListener('click', openNewProjectModal);
    document.getElementById('btn-empty-new-project')?.addEventListener('click', openNewProjectModal);

    document.getElementById('btn-mode-archive')?.addEventListener('click', () => {
      state.libraryActionMode = state.libraryActionMode === 'archive' ? null : 'archive';
      state.selectedProjectIds = [];
      render();
    });

    document.getElementById('btn-mode-delete')?.addEventListener('click', () => {
      state.libraryActionMode = state.libraryActionMode === 'delete' ? null : 'delete';
      state.selectedProjectIds = [];
      render();
    });

    document.getElementById('btn-bulk-cancel')?.addEventListener('click', () => {
      state.libraryActionMode = null;
      state.selectedProjectIds = [];
      render();
    });

    document.getElementById('btn-bulk-confirm')?.addEventListener('click', async () => {
      if (!state.selectedProjectIds.length) return;
      if (state.libraryActionMode === 'archive') {
        const archiveFlag = state.projectFilter !== 'archived';
        await setProjectsArchived(state.selectedProjectIds, archiveFlag);
      } else if (state.libraryActionMode === 'delete') {
        const targets = state.projects.filter((p) => state.selectedProjectIds.includes(p.id) && p.ownerId === state.user.id);
        openDeleteProjectsConfirmModal(targets);
      }
    });

    document.querySelectorAll('[data-pfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.projectFilter = btn.getAttribute('data-pfilter');
        state.libraryActionMode = null;
        state.selectedProjectIds = [];
        render();
      });
    });

    const searchInput = document.getElementById('project-search-input');
    searchInput?.addEventListener('input', (e) => {
      state.projectSearch = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const next = document.getElementById('project-search-input');
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    });

    document.querySelectorAll('[data-quick-archive]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-quick-archive');
        const proj = state.projects.find((p) => p.id === id);
        if (proj) await setProjectsArchived([id], !proj.archived);
      });
    });

    document.querySelectorAll('[data-quick-delete]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-quick-delete');
        const proj = state.projects.find((p) => p.id === id);
        if (proj) openDeleteProjectsConfirmModal([proj]);
      });
    });

    document.querySelectorAll('[data-quick-leave]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-quick-leave');
        const proj = state.projects.find((p) => p.id === id);
        if (proj) openLeaveProjectConfirmModal(proj);
      });
    });

    const toggleSelect = (id, isOwned) => {
      if (state.libraryActionMode === 'delete' && !isOwned) {
        toast('Only the project owner can delete a project. Click the Leave icon on the card instead.');
        return;
      }
      if (state.selectedProjectIds.includes(id)) {
        state.selectedProjectIds = state.selectedProjectIds.filter((x) => x !== id);
      } else {
        state.selectedProjectIds = [...state.selectedProjectIds, id];
      }
      render();
    };

    document.querySelectorAll('[data-select-project]').forEach((cb) => {
      cb.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = cb.getAttribute('data-select-project');
        const proj = state.projects.find((p) => p.id === id);
        toggleSelect(id, proj?.ownerId === state.user.id);
      });
    });

    document.querySelectorAll('[data-open-project]').forEach((card) => {
      const id = card.getAttribute('data-open-project');
      const isOwned = card.getAttribute('data-owned') === '1';
      const act = () => {
        if (state.libraryActionMode) {
          toggleSelect(id, isOwned);
        } else {
          openProject(id);
        }
      };
      card.addEventListener('click', act);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          act();
        }
      });
    });
  }

  // =========================================================================
  // PROJECT WORKSPACE VIEW
  // =========================================================================
  function renderWorkspaceView() {
    const showNotes = state.layoutMode === 'split' || state.layoutMode === 'notes';
    const showDiscussion = state.layoutMode === 'split' || state.layoutMode === 'discussion';
    const notesWidth = state.layoutMode === 'split' ? `${state.splitPercent}%` : '100%';
    const discWidth = state.layoutMode === 'split' ? `${100 - state.splitPercent}%` : '100%';

    return `
      <div class="workspace-shell">
        <header id="workspace-header" class="topbar">${renderWorkspaceHeaderInner()}</header>
        <div id="workspace-panes" class="workspace-panes">
          ${showNotes ? `<section id="pane-private" class="pane pane-private" data-drop-hint="Drop image or PDF to attach to Private Note" style="width:${notesWidth};">${renderPrivatePaneInner()}</section>` : ''}
          ${state.layoutMode === 'split' ? `<div id="pane-splitter" class="splitter" title="Drag to resize panes"></div>` : ''}
          ${showDiscussion ? `<section id="pane-discussion" class="pane pane-discussion" data-drop-hint="Drop image or PDF to upload to Discussion" style="width:${discWidth};">${renderDiscussionPaneInner()}</section>` : ''}
        </div>
      </div>
    `;
  }

  function renderWorkspaceHeaderInner() {
    const p = state.activeProject;
    const isOwner = p.ownerId === state.user.id;
    return `
      <div class="topbar-left">
        <button type="button" id="btn-back-projects" class="btn btn-ghost btn-sm">${icons.back} <img src="${BRAND_LOGO_SRC}" alt="" class="brand-logo-mini" onerror="if(!this.dataset.triedRel){this.dataset.triedRel='1';this.src='./quokka-logo.svg';}else{this.style.display='none';}" /> <span>Projects</span></button>
        <div class="workspace-title-group">
          <h1 id="workspace-project-title" class="workspace-project-title" title="${isOwner ? 'Click to edit project details' : 'Click to view project README'}">${esc(p.title)}</h1>
          <span class="tag-chip">${esc(p.tag)}</span>
        </div>
      </div>
      <div class="topbar-right">
        <div class="layout-segmented" role="group" aria-label="Workspace layout">
          <button type="button" class="layout-seg-btn ${state.layoutMode === 'notes' ? 'active' : ''}" data-layout="notes">Notes</button>
          <button type="button" class="layout-seg-btn ${state.layoutMode === 'split' ? 'active' : ''}" data-layout="split">Split</button>
          <button type="button" class="layout-seg-btn ${state.layoutMode === 'discussion' ? 'active' : ''}" data-layout="discussion">Discussion</button>
        </div>
        <button type="button" id="btn-manage-members" class="btn btn-secondary btn-sm">
          <span class="avatar-stack">${p.members.slice(0, 3).map((m) => avatarHtml(m, 20)).join('')}</span>
          ${icons.userPlus} <span>Add by ID (${p.members.length})</span>
        </button>
        <button type="button" id="btn-copy-my-id-ws" class="id-badge clickable" title="Your User ID — click to copy">
          ${esc(state.user.userCode)} ${icons.copy}
        </button>
        <button type="button" id="btn-logout-ws" class="btn btn-icon" title="Sign out">${icons.logout}</button>
      </div>
    `;
  }

  function renderWorkspaceHeader() {
    const el = document.getElementById('workspace-header');
    if (el) {
      el.innerHTML = renderWorkspaceHeaderInner();
      bindWorkspaceHeaderEvents();
    }
  }

  // ---- Left Pane: Private Quick Notes (随手记) ----
  function getFilteredNotes() {
    const q = state.noteSearch.trim().toLowerCase();
    return state.notes.filter((n) => {
      if (state.notePinnedOnly && !n.pinned) return false;
      if (
        state.noteFilterTag !== 'all' &&
        !(n.tags || []).some((t) => t.toLowerCase() === state.noteFilterTag.toLowerCase())
      ) {
        return false;
      }
      if (
        q &&
        !(n.title || '').toLowerCase().includes(q) &&
        !(n.content || '').toLowerCase().includes(q) &&
        !(n.tags || []).some((t) => t.toLowerCase().includes(q)) &&
        !(n.attachments || []).some((a) => (a.filename || '').toLowerCase().includes(q)) &&
        !(n.messageBundles || []).some(
          (b) =>
            (b.label || '').toLowerCase().includes(q) ||
            (b.messages || []).some(
              (m) => (m.content || '').toLowerCase().includes(q) || (m.author?.name || '').toLowerCase().includes(q)
            )
        )
      ) {
        return false;
      }
      return true;
    });
  }

  function getUniqueTags(list) {
    const out = [];
    const seen = new Set();
    for (const raw of list || []) {
      const t = normalizeNoteTag(raw);
      if (!t) continue;
      const k = t.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(t);
    }
    return out;
  }

  function renderStagedConvChipsHtml(bundles, scope) {
    if (!bundles || !bundles.length) return '';
    return `
      <div class="pending-conv-list">
        ${bundles
          .map(
            (b) => `
          <span class="pending-conv-chip">
            <button type="button" class="pending-conv-open" data-open-conv-note="" data-open-conv-id="${esc(b.id)}" data-open-conv-scope="${esc(scope)}" title="Click to preview saved conversation (${(b.messages || []).length} messages)">
              ${icons.link}
              <span>${esc(b.label)}</span>
            </button>
            <button type="button" class="btn btn-icon" style="width:18px;height:18px;" data-remove-conv-id="${esc(b.id)}" data-remove-conv-scope="${esc(scope)}" title="Remove conversation link">${icons.close}</button>
          </span>
        `
          )
          .join('')}
      </div>
    `;
  }

  function renderPrivatePaneInner() {
    const filtered = getFilteredNotes();
    const composerPalette = getUniqueTags([...state.projectNoteTags, ...state.composerTags]);
    const usedTags = getUniqueTags(state.notes.flatMap((n) => n.tags || []));
    return `
      <div class="pane-header">
        <div class="pane-header-title">
          <h2>Private Quick Notes <span style="font-weight:400;color:var(--ink-muted);">· 随手记</span></h2>
          <span class="privacy-pill">${icons.lock} Only visible to you</span>
        </div>
        <div class="pane-header-actions">
          <button type="button" id="btn-manage-note-tags" class="btn btn-secondary btn-sm" title="Customize #tags for this project">
            <span># Tags</span>
          </button>
          <span class="mono" style="font-size:11.5px;color:var(--ink-muted);">${state.notes.length}</span>
        </div>
      </div>

      <div class="quick-capture">
        <div id="quick-capture-box" class="quick-capture-box">
          <input id="quick-note-title-input" class="quick-note-title-input" placeholder="Note title (optional)…" />
          <textarea id="quick-note-input" placeholder="Write a note ($LaTeX$ supported), drag &amp; drop images/PDFs, or link chat messages… (⌘/Ctrl + Enter)"></textarea>
          ${
            state.noteCaptureError
              ? `<div class="quick-capture-error">
                  <span>${esc(state.noteCaptureError)}</span>
                  <button type="button" id="btn-dismiss-capture-err" class="btn btn-icon" style="width:20px;height:20px;color:var(--accent-danger);">${icons.close}</button>
                </div>`
              : ''
          }
          ${renderStagedConvChipsHtml(state.pendingNoteBundles, 'pending')}
          ${state.pendingNoteFiles.length ? `<div class="quick-capture-pending">${renderPendingFilesHtml(state.pendingNoteFiles, 'note')}</div>` : ''}
          <div class="quick-capture-footer">
            <div class="tag-selector">
              ${composerPalette.map((t) => `<button type="button" class="tag-toggle ${state.composerTags.includes(t) ? 'active' : ''}" data-composer-tag="${esc(t)}">#${esc(t)}</button>`).join('')}
              <span class="custom-tag-inline" title="Create a custom #tag for this project">
                <span class="custom-tag-hash">#</span>
                <input id="new-custom-tag-input" class="custom-tag-input" placeholder="add tag" maxlength="28" />
                <button type="button" id="btn-add-custom-tag" class="custom-tag-add-btn" title="Add #tag">+</button>
              </span>
            </div>
            <div class="quick-capture-actions">
              <input id="note-file-input" type="file" accept="image/png,image/jpeg,image/gif,image/webp,application/pdf" multiple hidden />
              <button type="button" id="btn-attach-note" class="btn btn-icon" title="Attach image or PDF (private, up to 10 MB)">${icons.paperclip}</button>
              <button type="button" id="btn-capture-note" class="btn btn-primary btn-sm" ${state.uploadingNote ? 'disabled' : ''}>
                ${icons.plus} ${state.uploadingNote ? 'Saving…' : 'Add New Note'}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="notes-toolbar">
        <div class="notes-filter-chips">
          <button type="button" class="tag-toggle ${state.noteFilterTag === 'all' && !state.notePinnedOnly ? 'active' : ''}" data-note-filter="all">All</button>
          <button type="button" class="tag-toggle ${state.notePinnedOnly ? 'active' : ''}" id="btn-filter-pinned">Pinned</button>
          ${usedTags.map((t) => `<button type="button" class="tag-toggle ${state.noteFilterTag.toLowerCase() === t.toLowerCase() ? 'active' : ''}" data-note-filter="${esc(t)}">#${esc(t)}</button>`).join('')}
        </div>
        <input id="notes-search-input" class="input notes-search" placeholder="Filter notes..." value="${esc(state.noteSearch)}" />
      </div>

      <div id="notes-list" class="notes-list">
        ${
          filtered.length === 0
            ? `<div style="text-align:center;padding:40px 16px;color:var(--ink-muted);font-size:13px;">
                ${state.notes.length === 0 ? 'Your private scratchpad for this project is empty.<br/>Jot thoughts, attach private images &amp; PDFs, or drag/link chat conversations above.' : 'No notes match your current filter.'}
               </div>`
            : filtered.map(renderNoteCard).join('')
        }
      </div>
    `;
  }

  function renderNoteCard(n) {
    const isEditing = state.editingNoteId === n.id;
    const editTagPalette = isEditing ? getUniqueTags([...state.projectNoteTags, ...state.editingNoteTags]) : [];
    const remainingAtts = isEditing
      ? (n.attachments || []).filter((a) => !state.removedEditNoteAttIds.includes(a.id))
      : [];
    return `
      <article class="note-card ${n.pinned ? 'pinned' : ''} ${isEditing ? 'editing-note' : ''}" data-note-id="${esc(n.id)}" ${isEditing ? 'data-file-drop-inner="1" data-drop-hint="Drop image or PDF to attach to this note"' : ''}>
        <div class="note-card-header">
          <span class="note-timestamp">
            ${n.pinned ? `<span class="pin-badge">Pinned</span> · ` : ''}${esc(timeAgo(n.updatedAt))}
          </span>
          <div class="note-actions">
            <button type="button" class="btn btn-icon" data-pin-note="${esc(n.id)}" title="${n.pinned ? 'Unpin' : 'Pin'}">${icons.pin}</button>
            <button type="button" class="btn btn-icon" data-edit-note="${esc(n.id)}" title="Edit note">${icons.edit}</button>
            <button type="button" class="btn btn-icon" data-promote-note="${esc(n.id)}" title="Share a copy to Public Discussion">${icons.shareRight}</button>
            <button type="button" class="btn btn-icon" data-delete-note="${esc(n.id)}" title="Delete note">${icons.trash}</button>
          </div>
        </div>
        ${
          isEditing
            ? `
          <div class="note-edit-area">
            <input id="edit-note-title-${esc(n.id)}" class="input" placeholder="Note title (optional)…" value="${esc(n.title || '')}" style="font-weight:600;" />
            <textarea id="edit-note-textarea-${esc(n.id)}" class="textarea" data-edit-note-textarea="${esc(n.id)}">${esc(n.content)}</textarea>
            ${renderStagedConvChipsHtml(state.editingNoteBundles, 'edit')}
            <div class="tag-selector">
              ${editTagPalette.map((t) => `<button type="button" class="tag-toggle ${state.editingNoteTags.includes(t) ? 'active' : ''}" data-edit-note-tag="${esc(t)}">#${esc(t)}</button>`).join('')}
              <span class="custom-tag-inline" title="Add a new #tag to this project">
                <span class="custom-tag-hash">#</span>
                <input id="edit-custom-tag-input" class="custom-tag-input" placeholder="add tag" maxlength="28" />
                <button type="button" id="btn-add-edit-custom-tag" class="custom-tag-add-btn" title="Add #tag">+</button>
              </span>
            </div>
            ${
              remainingAtts.length
                ? `
              <div class="edit-att-list">
                ${remainingAtts
                  .map(
                    (att) => `
                  <div class="pending-att-chip">
                    ${att.mimeType.startsWith('image/') ? `<img class="pending-att-thumb" src="${esc(att.url)}" alt="${esc(att.filename)}" />` : `<span class="att-pdf-badge" style="width:26px;height:26px;font-size:9px;">PDF</span>`}
                    <span class="pending-att-name" title="${esc(att.filename)}">${esc(att.filename)}</span>
                    <button type="button" class="btn btn-icon" style="width:20px;height:20px;" data-remove-edit-att="${esc(att.id)}" title="Remove attachment">${icons.close}</button>
                  </div>
                `
                  )
                  .join('')}
              </div>
            `
                : ''
            }
            ${renderPendingFilesHtml(state.pendingEditNoteFiles, 'note-edit')}
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <div>
                <input id="edit-note-file-input" type="file" accept="image/png,image/jpeg,image/gif,image/webp,application/pdf" multiple hidden />
                <button type="button" id="btn-attach-edit-note" class="btn btn-secondary btn-sm" title="Attach image or PDF">${icons.paperclip} Attach image/PDF</button>
              </div>
              <div style="display:flex;gap:8px;">
                <button type="button" class="btn btn-secondary btn-sm" data-cancel-edit>Cancel</button>
                <button type="button" class="btn btn-primary btn-sm" data-save-edit="${esc(n.id)}" ${state.uploadingNote ? 'disabled' : ''}>
                  ${state.uploadingNote ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        `
            : `
          ${n.title ? `<h3 class="note-title">${renderTextWithLatex(n.title)}</h3>` : ''}
          ${renderNoteContentWithLinks(n.content, n.messageBundles, n.id, 'workspace')}
          ${renderAttachmentsHtml(n.attachments)}
          ${n.tags && n.tags.length ? `<div class="note-card-tags">${n.tags.map((t) => `<button type="button" class="note-tag note-tag-clickable" data-note-filter="${esc(t)}" title="Filter by #${esc(t)}">#${esc(t)}</button>`).join('')}</div>` : ''}
        `
        }
      </article>
    `;
  }

  function renderPrivatePane() {
    const el = document.getElementById('pane-private');
    if (el) {
      el.innerHTML = renderPrivatePaneInner();
      bindPrivatePaneEvents();
    }
  }

  // ---- Right Pane: Public Discussion + Threads + Images/PDFs ----
  function renderPendingFilesHtml(list, scope) {
    if (!list || !list.length) return '';
    return `
      <div class="pending-attachments">
        ${list
          .map((item) => {
            const isImg = item.file.type.startsWith('image/');
            return `
              <div class="pending-att-chip">
                ${isImg ? `<img class="pending-att-thumb" src="${esc(item.previewUrl)}" alt="${esc(item.file.name)}" />` : `<span class="att-pdf-badge" style="width:26px;height:26px;font-size:9px;">PDF</span>`}
                <span class="pending-att-name" title="${esc(item.file.name)}">${esc(item.file.name)}</span>
                <button type="button" class="btn btn-icon" style="width:20px;height:20px;" data-remove-pending="${esc(item.tempId)}" data-pending-scope="${scope}" title="Remove">${icons.close}</button>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function renderAttachmentsHtml(attachments) {
    if (!attachments || !attachments.length) return '';
    return `
      <div class="attachments-grid">
        ${attachments
          .map((att) => {
            if (att.mimeType.startsWith('image/')) {
              return `
                <button type="button" class="att-image-btn" data-preview-att="${esc(att.id)}" title="Click to enlarge ${esc(att.filename)}">
                  <img src="${esc(att.url)}" alt="${esc(att.filename)}" loading="lazy" />
                </button>
              `;
            }
            return `
              <div class="att-pdf-card">
                <div class="att-pdf-info">
                  <span class="att-pdf-badge">PDF</span>
                  <div style="min-width:0;">
                    <div class="att-pdf-name" title="${esc(att.filename)}">${esc(att.filename)}</div>
                    <div class="att-pdf-size">${esc(formatBytes(att.sizeBytes))}</div>
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                  <button type="button" class="btn btn-secondary btn-sm" data-preview-att="${esc(att.id)}">Preview</button>
                  <a class="btn btn-ghost btn-sm" href="${esc(att.url)}" target="_blank" rel="noopener" download="${esc(att.filename)}" title="Download PDF">${icons.download}</a>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function renderEditedTagHtml(editedAt) {
    if (!editedAt) return '';
    return `<span class="msg-edited-tag" title="Edited ${esc(formatFullDate(editedAt))}">(edited)</span>`;
  }

  function renderDiscussionHeaderInner() {
    const p = state.activeProject;
    const threadCount = state.messages.filter((m) => m.thread).length;
    const pinnedCount = state.messages.filter((m) => m.pinned).length;
    return `
      <div class="pane-header-title">
        <h2>Project Discussion</h2>
        <span class="public-pill">${icons.users} Shared · ${p.members.length} ${p.members.length === 1 ? 'member' : 'members'}</span>
      </div>
      <div class="pane-header-actions">
        <button type="button" id="btn-pinned-messages" class="btn btn-secondary btn-sm btn-pin-header ${pinnedCount > 0 ? 'has-pins' : ''}" title="View pinned messages">
          ${icons.pin} <span>Pinned (${pinnedCount})</span>
        </button>
        <button type="button" id="btn-all-threads" class="btn btn-secondary btn-sm" title="View all discussion threads">
          ${icons.branch} <span>Threads (${threadCount})</span>
        </button>
      </div>
    `;
  }

  function renderPinnedSummaryBar(pinnedMessages) {
    if (!pinnedMessages.length) return '';
    const latest = pinnedMessages[pinnedMessages.length - 1];
    const snippet = getMessagePlainText(latest.content).replace(/\s+/g, ' ').trim() || (latest.attachments[0] ? `[Attachment: ${latest.attachments[0].filename}]` : '(pinned message)');
    return `
      <button type="button" id="btn-pinned-summary-bar" class="pinned-summary-bar" title="Open all pinned messages">
        <span class="pinned-summary-left">
          <span class="pinned-summary-icon">${icons.pin}</span>
          <span class="pinned-summary-preview"><strong>${esc(latest.author.name)}:</strong> ${esc(snippet)}</span>
        </span>
        <span class="pinned-summary-cta">${pinnedMessages.length === 1 ? '1 pinned →' : `View all ${pinnedMessages.length} pinned →`}</span>
      </button>
    `;
  }

  function renderSelectionBar() {
    const count = state.selectedMessageIds.length;
    if (!count) return '';
    return `
      <div id="msg-selection-bar" class="msg-selection-bar" draggable="true" title="Drag this bar or any selected message into Create Private Note">
        <span class="msg-selection-drag-hint">
          ${icons.grip}
          <span>${count} ${count === 1 ? 'message' : 'messages'} selected · Drag into Private Note ←</span>
        </span>
        <div class="msg-selection-actions">
          <button type="button" id="btn-stage-selected-msgs" class="btn btn-primary btn-sm" style="padding:4px 9px;font-size:12px;">
            ${icons.link} <span>Link to Note</span>
          </button>
          <button type="button" id="btn-clear-selected-msgs" class="btn btn-secondary btn-sm" style="padding:4px 9px;font-size:12px;">
            Clear
          </button>
        </div>
      </div>
    `;
  }

  function renderDiscussionPaneInner() {
    const activeParent = state.activeThreadMessageId
      ? state.messages.find((m) => m.id === state.activeThreadMessageId)
      : null;
    const pinnedMessages = state.messages.filter((m) => m.pinned);

    return `
      <div id="discussion-pane-header" class="pane-header">${renderDiscussionHeaderInner()}</div>
      ${state.selectedMessageIds.length ? renderSelectionBar() : renderPinnedSummaryBar(pinnedMessages)}
      <div id="messages-list" class="messages-list">
        ${
          state.messages.length === 0
            ? `<div style="text-align:center;padding:48px 18px;color:var(--ink-muted);font-size:13.5px;">
                No discussion messages yet.<br/>Start a conversation or attach images &amp; PDFs — right-click any message to select &amp; drag into a Private Note, pin, or start a thread.
               </div>`
            : state.messages.map(renderMessageRow).join('')
        }
      </div>

      <div class="chat-composer">
        ${renderPendingFilesHtml(state.pendingChatFiles, 'chat')}
        <div class="composer-box">
          <input id="chat-file-input" type="file" accept="image/png,image/jpeg,image/gif,image/webp,application/pdf" multiple hidden />
          <button type="button" id="btn-attach-chat" class="btn btn-icon" title="Attach image or PDF (up to 10 MB)">${icons.paperclip}</button>
          <textarea id="chat-message-input" rows="1" placeholder="Post to discussion ($LaTeX$ supported), paste or drag &amp; drop images/PDFs… (Enter to send)"></textarea>
          <button type="button" id="btn-send-message" class="btn btn-primary btn-sm" ${state.uploading ? 'disabled' : ''}>
            ${icons.send} ${state.uploading ? 'Sending…' : 'Send'}
          </button>
        </div>
      </div>

      ${activeParent ? renderThreadDrawer(activeParent) : ''}
      ${!activeParent && state.showAllThreadsIndex ? renderAllThreadsDrawer() : ''}
      ${!activeParent && !state.showAllThreadsIndex && state.showPinnedDrawer ? renderPinnedMessagesDrawer() : ''}
    `;
  }

  function renderMessageRow(m) {
    const isOwn = m.author.id === state.user.id;
    const isEditing = state.editingMessageId === m.id;
    const sharedNote = parseSharedNoteMessage(m.content);
    const selectMode = state.selectedMessageIds.length > 0;
    const isSelected = state.selectedMessageIds.includes(m.id);
    const rowClasses = [
      'message-row',
      m.pinned ? 'pinned-msg' : '',
      selectMode ? 'msg-selectable' : '',
      isSelected ? 'msg-selected' : '',
    ]
      .filter(Boolean)
      .join(' ');
    return `
      <div class="${rowClasses}" data-message-id="${esc(m.id)}" draggable="${isEditing ? 'false' : 'true'}">
        ${
          selectMode
            ? `<input type="checkbox" class="msg-select-check" data-toggle-select-msg="${esc(m.id)}" ${isSelected ? 'checked' : ''} aria-label="Select message" />`
            : ''
        }
        ${avatarHtml(m.author, 34)}
        <div class="message-body">
          <div class="message-meta">
            <span class="message-author">${esc(m.author.name)}</span>
            <span class="message-author-id">${esc(m.author.userCode)}</span>
            <span class="message-time" title="${esc(formatFullDate(m.createdAt))}">${esc(timeAgo(m.createdAt))}</span>
            ${m.pinned ? `<span class="msg-pinned-pill">${icons.pin} Pinned</span>` : ''}
            ${!m.content && m.editedAt ? renderEditedTagHtml(m.editedAt) : ''}
          </div>
          ${
            isEditing
              ? `
            <div class="msg-inline-edit">
              ${
                sharedNote
                  ? `<input id="edit-msg-note-title-${esc(m.id)}" class="input" placeholder="Note title (optional)…" value="${esc(sharedNote.title)}" style="font-weight:600;margin-bottom:6px;" />`
                  : ''
              }
              <textarea id="edit-msg-input-${esc(m.id)}" data-edit-msg-textarea="${esc(m.id)}">${esc(sharedNote ? sharedNote.content : m.content)}</textarea>
              <div class="msg-inline-edit-footer">
                <span class="msg-inline-edit-hint">Esc to cancel · Enter to save · Shift+Enter for new line</span>
                <div class="msg-inline-edit-actions">
                  <button type="button" class="btn btn-secondary btn-sm" data-cancel-edit-msg>Cancel</button>
                  <button type="button" class="btn btn-primary btn-sm" data-save-edit-msg="${esc(m.id)}">Save</button>
                </div>
              </div>
            </div>
            ${renderAttachmentsHtml(m.attachments)}
          `
              : renderMessageBodyHtml(m.content, m.editedAt, {
                  attachmentsHtml: renderAttachmentsHtml(m.attachments),
                })
          }

          ${
            m.reactions && m.reactions.length
              ? `
            <div class="reactions-row">
              ${m.reactions
                .map((r) => {
                  const reacted = r.userIds.includes(state.user.id);
                  return `<button type="button" class="reaction-pill ${reacted ? 'reacted' : ''}" data-react-msg="${esc(m.id)}" data-react-emoji="${esc(r.emoji)}">${esc(r.emoji)} <span>${r.count}</span></button>`;
                })
                .join('')}
            </div>
          `
              : ''
          }

          ${
            m.thread
              ? `
            <div class="thread-card" data-open-thread="${esc(m.id)}" role="button" tabindex="0">
              <span class="thread-card-icon">${icons.branch}</span>
              <div class="thread-card-info">
                <div class="thread-card-title">${esc(m.thread.title)}</div>
                <div class="thread-card-meta">
                  <strong>${m.thread.replyCount} ${m.thread.replyCount === 1 ? 'reply' : 'replies'}</strong>
                  <span>·</span>
                  <span>Last by ${esc(m.thread.lastAuthorName)} ${esc(timeAgo(m.thread.lastReplyAt))}</span>
                </div>
              </div>
              <span style="font-size:12px;font-weight:600;color:var(--accent-thread);">View →</span>
            </div>
          `
              : ''
          }
        </div>

        ${
          isEditing || selectMode
            ? ''
            : `
          <div class="message-hover-bar">
            ${QUICK_REACTIONS.map((em) => `<button type="button" class="hover-action-btn" data-react-msg="${esc(m.id)}" data-react-emoji="${em}" title="React ${em}">${em}</button>`).join('')}
            <span class="hover-bar-divider" aria-hidden="true"></span>
            <button type="button" class="hover-action-btn" data-start-thread="${esc(m.id)}" title="${m.thread ? 'Open thread' : 'Reply in thread'}">
              ${icons.branch} <span>${m.thread ? 'Thread' : 'Reply'}</span>
            </button>
            <button type="button" class="hover-action-btn ${m.pinned ? 'pinned-active' : ''}" data-pin-msg="${esc(m.id)}" title="${m.pinned ? 'Unpin message' : 'Pin message'}" aria-label="${m.pinned ? 'Unpin message' : 'Pin message'}">
              ${icons.pin} <span>${m.pinned ? 'Unpin' : 'Pin'}</span>
            </button>
            ${
              isOwn
                ? `<button type="button" class="hover-action-btn" data-edit-msg="${esc(m.id)}" title="Edit your message" aria-label="Edit message">
                    ${icons.edit} <span>Edit</span>
                  </button>
                  <button type="button" class="hover-action-btn danger" data-delete-msg="${esc(m.id)}" title="Delete your message" aria-label="Delete message">
                    ${icons.trash}
                  </button>`
                : ''
            }
            <button type="button" class="hover-action-btn" data-toggle-select-msg="${esc(m.id)}" title="Select multiple messages to drag or link into a Private Note (or right-click)" aria-label="Select message">
              ${icons.checkSquare}
            </button>
            <button type="button" class="hover-action-btn" data-save-to-notes="${esc(m.id)}" title="Insert hyperlink to this message into your Private Note" aria-label="Link to Private Note">
              ${icons.link}
            </button>
          </div>
        `
        }
      </div>
    `;
  }

  function renderThreadDrawer(parent) {
    const title = parent.thread ? parent.thread.title : getMessagePlainText(parent.content).slice(0, 56) || 'Attachment thread';
    return `
      <aside id="active-thread-drawer" class="thread-drawer" data-file-drop-inner="1" data-drop-hint="Drop image or PDF to upload to Thread" aria-label="Discussion thread">
        <div class="thread-drawer-header">
          <div class="thread-drawer-title-wrap">
            <button type="button" id="btn-close-thread" class="btn btn-icon">${icons.back}</button>
            <span style="color:var(--accent-thread);display:flex;">${icons.branch}</span>
            <h3 class="thread-drawer-title" title="${esc(title)}">${esc(title)}</h3>
          </div>
          <div style="display:inline-flex;align-items:center;gap:4px;flex-shrink:0;">
            <button type="button" id="btn-link-entire-thread" class="btn btn-secondary btn-sm" title="Insert a hyperlink to this entire thread into your Private Note">${icons.link} Link Thread</button>
            <button type="button" id="btn-rename-thread" class="btn btn-ghost btn-sm">${icons.edit} Rename</button>
          </div>
        </div>

        <div class="thread-starter-box">
          <div class="thread-starter-label">Thread Starter</div>
          <div style="display:flex;gap:10px;align-items:flex-start;">
            ${avatarHtml(parent.author, 28)}
            <div style="min-width:0;flex:1;">
              <div class="message-meta">
                <span class="message-author">${esc(parent.author.name)}</span>
                <span class="message-author-id">${esc(parent.author.userCode)}</span>
                <span class="message-time" title="${esc(formatFullDate(parent.createdAt))}">${esc(timeAgo(parent.createdAt))}</span>
                ${parent.pinned ? `<span class="msg-pinned-pill">${icons.pin} Pinned</span>` : ''}
                ${!parent.content && parent.editedAt ? renderEditedTagHtml(parent.editedAt) : ''}
              </div>
              ${renderMessageBodyHtml(parent.content, parent.editedAt, {
                compact: true,
                attachmentsHtml: renderAttachmentsHtml(parent.attachments),
              })}
            </div>
          </div>
        </div>

        <div id="thread-replies-list" class="messages-list">
          ${
            state.activeThreadReplies.length === 0
              ? `<div style="text-align:center;padding:32px 16px;color:var(--ink-muted);font-size:13px;">No replies yet. Add a follow-up or attach an image/PDF below.</div>`
              : state.activeThreadReplies
                  .map((r) => {
                    const isOwnReply = r.author.id === state.user.id;
                    const isEditingReply = state.editingReplyId === r.id;
                    return `
                <div class="message-row" data-reply-id="${esc(r.id)}">
                  ${avatarHtml(r.author, 30)}
                  <div class="message-body">
                    <div class="message-meta">
                      <span class="message-author">${esc(r.author.name)}</span>
                      <span class="message-author-id">${esc(r.author.userCode)}</span>
                      <span class="message-time" title="${esc(formatFullDate(r.createdAt))}">${esc(timeAgo(r.createdAt))}</span>
                      ${!r.content && r.editedAt ? renderEditedTagHtml(r.editedAt) : ''}
                    </div>
                    ${
                      isEditingReply
                        ? `
                      <div class="msg-inline-edit">
                        <textarea id="edit-reply-input-${esc(r.id)}" data-edit-reply-textarea="${esc(r.id)}">${esc(r.content)}</textarea>
                        <div class="msg-inline-edit-footer">
                          <span class="msg-inline-edit-hint">Esc to cancel · Enter to save</span>
                          <div class="msg-inline-edit-actions">
                            <button type="button" class="btn btn-secondary btn-sm" data-cancel-edit-reply>Cancel</button>
                            <button type="button" class="btn btn-primary btn-sm" data-save-edit-reply="${esc(r.id)}">Save</button>
                          </div>
                        </div>
                      </div>
                    `
                        : r.content
                          ? `<div class="message-text">${renderTextWithLatex(r.content)}${renderEditedTagHtml(r.editedAt)}</div>`
                          : ''
                    }
                    ${renderAttachmentsHtml(r.attachments)}
                  </div>
                  ${
                    isEditingReply
                      ? ''
                      : `
                    <div class="message-hover-bar">
                      ${
                        isOwnReply
                          ? `<button type="button" class="hover-action-btn" data-edit-reply="${esc(r.id)}" title="Edit your reply">
                              ${icons.edit} <span>Edit</span>
                            </button>
                            <button type="button" class="hover-action-btn danger" data-delete-reply="${esc(r.id)}" title="Delete your reply" aria-label="Delete reply">
                              ${icons.trash}
                            </button>`
                          : ''
                      }
                      <button type="button" class="hover-action-btn" data-save-reply-to-notes="${esc(r.id)}" title="Insert hyperlink to this reply into your Private Note">
                        ${icons.link} <span>Link to Note</span>
                      </button>
                    </div>
                  `
                  }
                </div>
              `;
                  })
                  .join('')
          }
        </div>

        <div class="chat-composer">
          ${renderPendingFilesHtml(state.pendingThreadFiles, 'thread')}
          <div class="composer-box">
            <input id="thread-file-input" type="file" accept="image/png,image/jpeg,image/gif,image/webp,application/pdf" multiple hidden />
            <button type="button" id="btn-attach-thread" class="btn btn-icon" title="Attach image or PDF (up to 10 MB)">${icons.paperclip}</button>
            <textarea id="thread-reply-input" rows="1" placeholder="Reply in thread ($LaTeX$ supported), paste or drag &amp; drop images/PDFs…"></textarea>
            <button type="button" id="btn-send-thread-reply" class="btn btn-primary btn-sm" ${state.uploading ? 'disabled' : ''}>
              ${icons.send} ${state.uploading ? 'Sending…' : 'Reply'}
            </button>
          </div>
        </div>
      </aside>
    `;
  }

  function renderAllThreadsDrawer() {
    const threaded = state.messages.filter((m) => m.thread);
    return `
      <aside class="thread-drawer" aria-label="All project threads">
        <div class="thread-drawer-header">
          <div class="thread-drawer-title-wrap">
            <button type="button" id="btn-close-threads-index" class="btn btn-icon">${icons.back}</button>
            <span style="color:var(--accent-thread);display:flex;">${icons.branch}</span>
            <h3 class="thread-drawer-title">Active Threads (${threaded.length})</h3>
          </div>
        </div>
        <div class="thread-index-list">
          ${
            threaded.length === 0
              ? `<div style="text-align:center;padding:42px 16px;color:var(--ink-muted);font-size:13px;">No threads yet. Hover any message and click <strong>Reply</strong>.</div>`
              : threaded
                  .map(
                    (m) => `
                <button type="button" class="thread-index-item" data-open-thread="${esc(m.id)}">
                  <div style="font-weight:600;color:var(--accent-thread);margin-bottom:4px;">${esc(m.thread.title)}</div>
                  <div style="font-size:12.5px;color:var(--ink-secondary);margin-bottom:8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                    ${esc(m.author.name)}: ${esc(getMessagePlainText(m.content) || '(attachment)')}
                  </div>
                  <div class="thread-card-meta">
                    <strong>${m.thread.replyCount} ${m.thread.replyCount === 1 ? 'reply' : 'replies'}</strong>
                    <span>·</span>
                    <span>Updated ${esc(timeAgo(m.thread.lastReplyAt))}</span>
                  </div>
                </button>
              `
                  )
                  .join('')
          }
        </div>
      </aside>
    `;
  }

  function renderPinnedMessagesDrawer() {
    const pinned = state.messages.filter((m) => m.pinned).slice().reverse();
    return `
      <aside class="thread-drawer" aria-label="Pinned messages">
        <div class="thread-drawer-header">
          <div class="thread-drawer-title-wrap">
            <button type="button" id="btn-close-pinned-drawer" class="btn btn-icon">${icons.back}</button>
            <span style="color:var(--accent-pin);display:flex;">${icons.pin}</span>
            <h3 class="thread-drawer-title" style="color:var(--accent-pin);">Pinned Messages (${pinned.length})</h3>
          </div>
        </div>
        <div class="thread-index-list">
          ${
            pinned.length === 0
              ? `<div style="text-align:center;padding:42px 16px;color:var(--ink-muted);font-size:13px;">No pinned messages yet.<br/>Hover any discussion message and click <strong>Pin</strong> so key decisions, links, or deadlines stay easy to find.</div>`
              : pinned
                  .map(
                    (m) => `
                <article class="pinned-drawer-card">
                  <div class="pinned-drawer-card-top">
                    <div class="pinned-drawer-author">
                      ${avatarHtml(m.author, 28)}
                      <div style="min-width:0;">
                        <div class="message-meta" style="margin-bottom:0;">
                          <span class="message-author">${esc(m.author.name)}</span>
                          <span class="message-author-id">${esc(m.author.userCode)}</span>
                          <span class="message-time" title="${esc(formatFullDate(m.createdAt))}">${esc(timeAgo(m.createdAt))}</span>
                        </div>
                      </div>
                    </div>
                    <div class="pinned-drawer-actions">
                      <button type="button" class="btn btn-secondary btn-sm" data-jump-msg="${esc(m.id)}" title="Jump to message in discussion">Jump</button>
                      <button type="button" class="btn btn-ghost btn-sm" data-pin-msg="${esc(m.id)}" title="Unpin message">Unpin</button>
                    </div>
                  </div>
                  ${renderMessageBodyHtml(m.content, m.editedAt, {
                    compact: true,
                    attachmentsHtml: renderAttachmentsHtml(m.attachments),
                  })}
                  ${
                    m.thread
                      ? `<button type="button" class="btn btn-ghost btn-sm" data-open-thread="${esc(m.id)}" style="align-self:flex-start;color:var(--accent-thread);padding:3px 6px;">
                          ${icons.branch} <span>${m.thread.replyCount} ${m.thread.replyCount === 1 ? 'reply' : 'replies'} in thread →</span>
                        </button>`
                      : ''
                  }
                </article>
              `
                  )
                  .join('')
          }
        </div>
      </aside>
    `;
  }

  function renderDiscussionPane() {
    const el = document.getElementById('pane-discussion');
    if (el) {
      el.innerHTML = renderDiscussionPaneInner();
      bindDiscussionPaneEvents();
    }
  }

  function scrollMessagesToBottom() {
    const el = document.getElementById('messages-list');
    if (el) el.scrollTop = el.scrollHeight;
  }

  function scrollThreadToBottom() {
    const el = document.getElementById('thread-replies-list');
    if (el) el.scrollTop = el.scrollHeight;
  }

  // ---- Workspace Event Binding ----
  function bindWorkspaceEvents() {
    bindWorkspaceHeaderEvents();
    bindPrivatePaneEvents();
    bindDiscussionPaneEvents();
    bindSplitterDrag();
  }

  function bindWorkspaceHeaderEvents() {
    document.getElementById('btn-back-projects')?.addEventListener('click', closeProject);
    document.getElementById('workspace-project-title')?.addEventListener('click', openEditProjectModal);
    document.getElementById('btn-manage-members')?.addEventListener('click', openMembersModal);
    document.getElementById('btn-copy-my-id-ws')?.addEventListener('click', () => copyText(state.user.userCode, 'Copied User ID'));
    document.getElementById('btn-logout-ws')?.addEventListener('click', handleLogout);
    document.querySelectorAll('[data-layout]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.layoutMode = btn.getAttribute('data-layout');
        render();
      });
    });
  }

  function bindSplitterDrag() {
    const splitter = document.getElementById('pane-splitter');
    const container = document.getElementById('workspace-panes');
    if (!splitter || !container) return;
    splitter.addEventListener('mousedown', (e) => {
      e.preventDefault();
      splitter.classList.add('dragging');
      const onMove = (ev) => {
        const rect = container.getBoundingClientRect();
        state.splitPercent = Math.min(72, Math.max(28, ((ev.clientX - rect.left) / rect.width) * 100));
        const p1 = document.getElementById('pane-private');
        const p2 = document.getElementById('pane-discussion');
        if (p1 && p2) {
          p1.style.width = `${state.splitPercent}%`;
          p2.style.width = `${100 - state.splitPercent}%`;
        }
      };
      const onUp = () => {
        splitter.classList.remove('dragging');
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
  }

  function openManageNoteTagsModal() {
    const renderBody = () => `
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="Manage project note tags">
        <div class="modal-header">
          <div>
            <h3>Project Private #Tags</h3>
            <div style="font-size:12px;color:var(--ink-muted);margin-top:2px;">Only visible to you in “${esc(state.activeProject.title)}”</div>
          </div>
          <button type="button" class="btn btn-icon" data-close-modal>${icons.close}</button>
        </div>
        <div class="modal-body">
          <form id="modal-add-tag-form" style="display:flex;gap:8px;">
            <input id="modal-new-tag-input" class="input" placeholder="e.g. lit-review, chapter-2, 实验 (comma separated)" style="flex:1;" />
            <button type="submit" class="btn btn-primary btn-sm">${icons.plus} Add</button>
          </form>
          <div>
            <div style="font-size:12px;font-weight:600;color:var(--ink-secondary);margin-bottom:8px;">Active tags in this project (${state.projectNoteTags.length})</div>
            ${
              state.projectNoteTags.length === 0
                ? `<div style="font-size:12.5px;color:var(--ink-muted);padding:12px;border:1px dashed var(--border-strong);border-radius:var(--radius-sm);text-align:center;">No tags configured yet. Add your own above.</div>`
                : `<div class="manage-tags-list">
                    ${state.projectNoteTags
                      .map(
                        (t) => `
                      <span class="manage-tag-pill">
                        <span>#${esc(t)}</span>
                        <button type="button" class="manage-tag-remove" data-delete-project-tag="${esc(t)}" title="Remove #${esc(t)}">${icons.close}</button>
                      </span>
                    `
                      )
                      .join('')}
                   </div>`
            }
          </div>
        </div>
        <div class="modal-footer" style="justify-content:space-between;">
          <button type="button" id="btn-reset-default-tags" class="btn btn-ghost btn-sm">Restore defaults</button>
          <button type="button" class="btn btn-primary btn-sm" data-close-modal>Done</button>
        </div>
      </div>
    `;

    const refreshModal = () => {
      showModal(renderBody());
      document.getElementById('modal-new-tag-input')?.focus();
      document.getElementById('modal-add-tag-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const raw = document.getElementById('modal-new-tag-input')?.value || '';
        const parts = raw.split(/[,，\n]+/).map(normalizeNoteTag).filter(Boolean);
        if (!parts.length) return;
        await saveProjectNoteTags(state.activeProject.id, [...state.projectNoteTags, ...parts]);
        renderPrivatePane();
        refreshModal();
      });
      document.querySelectorAll('[data-delete-project-tag]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const tag = btn.getAttribute('data-delete-project-tag');
          const next = state.projectNoteTags.filter((t) => t.toLowerCase() !== tag.toLowerCase());
          state.composerTags = state.composerTags.filter((t) => t.toLowerCase() !== tag.toLowerCase());
          await saveProjectNoteTags(state.activeProject.id, next);
          renderPrivatePane();
          refreshModal();
        });
      });
      document.getElementById('btn-reset-default-tags')?.addEventListener('click', async () => {
        await saveProjectNoteTags(state.activeProject.id, [...QUICK_TAGS]);
        renderPrivatePane();
        refreshModal();
        toast('Restored default #tags');
      });
    };

    refreshModal();
  }

  function bindPrivatePaneEvents() {
    const pane = document.getElementById('pane-private');
    if (!pane) return;

    const titleInput = document.getElementById('quick-note-title-input');
    const noteInput = document.getElementById('quick-note-input');

    const preserveComposerRender = () => {
      const prevTitle = document.getElementById('quick-note-title-input')?.value || '';
      const prevBody = document.getElementById('quick-note-input')?.value || '';
      const prevScroll = document.getElementById('notes-list')?.scrollTop;
      renderPrivatePane();
      const nextTitle = document.getElementById('quick-note-title-input');
      const nextBody = document.getElementById('quick-note-input');
      if (nextTitle) nextTitle.value = prevTitle;
      if (nextBody) nextBody.value = prevBody;
      if (typeof prevScroll === 'number') {
        const nextList = document.getElementById('notes-list');
        if (nextList) nextList.scrollTop = prevScroll;
      }
    };

    const preserveEditRender = (noteId) => {
      const prevTitle = document.getElementById(`edit-note-title-${noteId}`)?.value;
      const prevBody = document.getElementById(`edit-note-textarea-${noteId}`)?.value;
      const prevScroll = document.getElementById('notes-list')?.scrollTop;
      renderPrivatePane();
      const nextTitle = document.getElementById(`edit-note-title-${noteId}`);
      const nextBody = document.getElementById(`edit-note-textarea-${noteId}`);
      if (nextTitle && typeof prevTitle === 'string') nextTitle.value = prevTitle;
      if (nextBody && typeof prevBody === 'string') nextBody.value = prevBody;
      if (typeof prevScroll === 'number') {
        const nextList = document.getElementById('notes-list');
        if (nextList) nextList.scrollTop = prevScroll;
      }
    };

    document.getElementById('btn-manage-note-tags')?.addEventListener('click', openManageNoteTagsModal);

    const addCustomComposerTag = async () => {
      const input = document.getElementById('new-custom-tag-input');
      const cleaned = normalizeNoteTag(input?.value || '');
      if (!cleaned) return;
      const existing = state.projectNoteTags.find((t) => t.toLowerCase() === cleaned.toLowerCase());
      const finalTag = existing || cleaned;
      if (!existing) {
        await saveProjectNoteTags(state.activeProject.id, [...state.projectNoteTags, finalTag]);
      }
      if (!state.composerTags.some((t) => t.toLowerCase() === finalTag.toLowerCase())) {
        state.composerTags = [...state.composerTags, finalTag];
      }
      preserveComposerRender();
      toast(existing ? `Selected #${finalTag}` : `Added #${finalTag} to this project`);
    };

    document.getElementById('btn-add-custom-tag')?.addEventListener('click', addCustomComposerTag);
    document.getElementById('new-custom-tag-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addCustomComposerTag();
      }
    });

    const noteFileInput = document.getElementById('note-file-input');
    document.getElementById('btn-attach-note')?.addEventListener('click', () => noteFileInput?.click());
    noteFileInput?.addEventListener('change', (e) => queueFiles(e.target.files, 'note'));

    const onNotePaste = (e) => {
      const files = Array.from(e.clipboardData?.files || []);
      if (files.length) {
        e.preventDefault();
        queueFiles(files, 'note');
      }
    };
    titleInput?.addEventListener('paste', onNotePaste);
    noteInput?.addEventListener('paste', onNotePaste);

    const captureBox = document.getElementById('quick-capture-box');
    if (captureBox) {
      captureBox.addEventListener('dragover', (e) => {
        if (e.dataTransfer?.types?.includes('application/x-quokka-messages')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          captureBox.classList.add('drop-active');
        }
      });
      captureBox.addEventListener('dragleave', (e) => {
        if (!captureBox.contains(e.relatedTarget)) {
          captureBox.classList.remove('drop-active');
        }
      });
      captureBox.addEventListener('drop', (e) => {
        captureBox.classList.remove('drop-active');
        const raw = e.dataTransfer?.getData('application/x-quokka-messages');
        if (!raw) return;
        e.preventDefault();
        try {
          const ids = JSON.parse(raw);
          if (Array.isArray(ids) && ids.length) stageMessagesToNoteComposer(ids);
        } catch {}
      });
    }

    bindFileDropZone(pane, 'note');
    const editingCard = pane.querySelector('.note-card.editing-note');
    if (editingCard) bindFileDropZone(editingCard, 'note-edit', { isInner: true });

    document.getElementById('btn-dismiss-capture-err')?.addEventListener('click', () => {
      state.noteCaptureError = '';
      preserveComposerRender();
    });

    const removeTokenFromText = (text, convId) => {
      const escaped = convId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return String(text || '')
        .replace(new RegExp(`\\s*\\[\\[chat:${escaped}(?:\\|[^\\]]*)?\\]\\]`, 'g'), '')
        .trim();
    };

    pane.querySelectorAll('[data-remove-conv-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const convId = btn.getAttribute('data-remove-conv-id');
        const scope = btn.getAttribute('data-remove-conv-scope');
        if (scope === 'edit' && state.editingNoteId) {
          const editId = state.editingNoteId;
          const bEl = document.getElementById(`edit-note-textarea-${editId}`);
          if (bEl) bEl.value = removeTokenFromText(bEl.value, convId);
          state.editingNoteBundles = state.editingNoteBundles.filter((b) => b.id !== convId);
          preserveEditRender(editId);
        } else {
          const bEl = document.getElementById('quick-note-input');
          if (bEl) bEl.value = removeTokenFromText(bEl.value, convId);
          state.pendingNoteBundles = state.pendingNoteBundles.filter((b) => b.id !== convId);
          preserveComposerRender();
        }
      });
    });

    const capture = async () => {
      if (state.uploadingNote) return;
      const curTitleEl = document.getElementById('quick-note-title-input');
      const curNoteEl = document.getElementById('quick-note-input');
      const captureBtn = document.getElementById('btn-capture-note');
      const title = curTitleEl?.value.trim() || '';
      const content = curNoteEl?.value.trim() || '';
      const queued = [...state.pendingNoteFiles];
      const pendingBundles = [...state.pendingNoteBundles];
      const tagsToSave = [...state.composerTags];

      if (!content && !title && !queued.length && !pendingBundles.length) {
        toast('Write a note, attach a file, or link a conversation first.');
        curNoteEl?.focus();
        return;
      }

      state.uploadingNote = true;
      state.noteCaptureError = '';
      if (captureBtn) {
        captureBtn.disabled = true;
        captureBtn.innerHTML = `${icons.plus} Saving…`;
      }

      try {
        const frozenBundles = pendingBundles.length ? await freezeBundlesAttachments(pendingBundles) : [];
        const insertPayload = {
          project_id: state.activeProject.id,
          user_id: state.user.id,
          title,
          content,
          tags: tagsToSave,
          pinned: false,
        };
        if (frozenBundles.length) insertPayload.message_bundle = frozenBundles;

        const { data: inserted, error } = await sb
          .from('private_notes')
          .insert(insertPayload)
          .select('id')
          .single();
        if (error) throw error;

        if (queued.length) {
          await uploadQueuedAttachments(queued, { noteId: inserted.id });
        }

        // Only clear composer state AFTER save succeeds!
        state.pendingNoteFiles = [];
        state.pendingNoteBundles = [];
        state.composerTags = [];
        state.noteCaptureError = '';
        await loadPrivateNotes(state.activeProject.id);
        state.uploadingNote = false;
        renderPrivatePane();
        document.getElementById('quick-note-title-input')?.focus();
        toast('Private note saved');
      } catch (err) {
        state.uploadingNote = false;
        const msg = err?.message || 'Could not save private note.';
        state.noteCaptureError = msg.includes('message_bundle')
          ? 'Please run the 2-line message_bundle SQL migration in Supabase SQL Editor, then click Add New Note again.'
          : msg;
        toast(state.noteCaptureError);
        preserveComposerRender();
      }
    };

    document.getElementById('btn-capture-note')?.addEventListener('click', capture);
    titleInput?.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); capture(); }
      else if (e.key === 'Enter') { e.preventDefault(); noteInput?.focus(); }
    });
    noteInput?.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); capture(); }
    });

    pane.querySelectorAll('[data-composer-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tag = btn.getAttribute('data-composer-tag');
        state.composerTags = state.composerTags.includes(tag)
          ? state.composerTags.filter((t) => t !== tag)
          : [...state.composerTags, tag];
        btn.classList.toggle('active');
      });
    });

    pane.querySelectorAll('[data-remove-pending]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-remove-pending');
        const scope = btn.getAttribute('data-pending-scope');
        if (scope === 'note-edit') {
          state.pendingEditNoteFiles = state.pendingEditNoteFiles.filter((a) => a.tempId !== id);
          if (state.editingNoteId) preserveEditRender(state.editingNoteId);
        } else {
          state.pendingNoteFiles = state.pendingNoteFiles.filter((a) => a.tempId !== id);
          preserveComposerRender();
        }
      });
    });

    pane.querySelectorAll('[data-preview-att]').forEach((el) => {
      el.addEventListener('click', () => {
        const att = findAttachmentById(el.getAttribute('data-preview-att'));
        if (att) openAttachmentPreviewModal(att);
      });
    });

    pane.querySelectorAll('[data-open-conv-id]').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        openConversationByRef(
          link.getAttribute('data-open-conv-note'),
          link.getAttribute('data-open-conv-id'),
          link.getAttribute('data-open-conv-scope') || 'workspace'
        );
      });
    });

    pane.querySelectorAll('[data-note-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.noteFilterTag = btn.getAttribute('data-note-filter');
        if (state.noteFilterTag === 'all') state.notePinnedOnly = false;
        renderPrivatePane();
      });
    });
    document.getElementById('btn-filter-pinned')?.addEventListener('click', () => {
      state.notePinnedOnly = !state.notePinnedOnly;
      renderPrivatePane();
    });

    const searchEl = document.getElementById('notes-search-input');
    searchEl?.addEventListener('input', (e) => {
      state.noteSearch = e.target.value;
      const pos = e.target.selectionStart;
      renderPrivatePane();
      const next = document.getElementById('notes-search-input');
      if (next) { next.focus(); next.setSelectionRange(pos, pos); }
    });

    pane.querySelectorAll('[data-pin-note]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-pin-note');
        const note = state.notes.find((n) => n.id === id);
        if (!note) return;
        const { error } = await sb.from('private_notes').update({ pinned: !note.pinned, updated_at: new Date().toISOString() }).eq('id', id);
        if (error) return toast(error.message);
        await loadPrivateNotes(state.activeProject.id);
        renderPrivatePane();
      });
    });

    pane.querySelectorAll('[data-edit-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-edit-note');
        const note = state.notes.find((n) => n.id === id);
        state.editingNoteId = id;
        state.editingNoteTags = [...(note?.tags || [])];
        state.editingNoteBundles = [...(note?.messageBundles || [])];
        state.pendingEditNoteFiles = [];
        state.removedEditNoteAttIds = [];
        renderPrivatePane();
        document.getElementById(`edit-note-title-${state.editingNoteId}`)?.focus();
      });
    });

    pane.querySelectorAll('[data-edit-note-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tag = btn.getAttribute('data-edit-note-tag');
        state.editingNoteTags = state.editingNoteTags.includes(tag)
          ? state.editingNoteTags.filter((t) => t !== tag)
          : [...state.editingNoteTags, tag];
        btn.classList.toggle('active');
      });
    });

    const addCustomEditTag = async () => {
      const input = document.getElementById('edit-custom-tag-input');
      const cleaned = normalizeNoteTag(input?.value || '');
      if (!cleaned || !state.editingNoteId) return;
      const existing = state.projectNoteTags.find((t) => t.toLowerCase() === cleaned.toLowerCase());
      const finalTag = existing || cleaned;
      if (!existing) {
        await saveProjectNoteTags(state.activeProject.id, [...state.projectNoteTags, finalTag]);
      }
      if (!state.editingNoteTags.some((t) => t.toLowerCase() === finalTag.toLowerCase())) {
        state.editingNoteTags = [...state.editingNoteTags, finalTag];
      }
      preserveEditRender(state.editingNoteId);
    };

    document.getElementById('btn-add-edit-custom-tag')?.addEventListener('click', addCustomEditTag);
    document.getElementById('edit-custom-tag-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addCustomEditTag();
      }
    });

    const editNoteFileInput = document.getElementById('edit-note-file-input');
    document.getElementById('btn-attach-edit-note')?.addEventListener('click', () => editNoteFileInput?.click());
    editNoteFileInput?.addEventListener('change', (e) => queueFiles(e.target.files, 'note-edit'));

    pane.querySelectorAll('[data-edit-note-textarea]').forEach((ta) => {
      ta.addEventListener('paste', (e) => {
        const files = Array.from(e.clipboardData?.files || []);
        if (files.length) {
          e.preventDefault();
          queueFiles(files, 'note-edit');
        }
      });
    });

    pane.querySelectorAll('[data-remove-edit-att]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const attId = btn.getAttribute('data-remove-edit-att');
        if (!state.removedEditNoteAttIds.includes(attId)) {
          state.removedEditNoteAttIds = [...state.removedEditNoteAttIds, attId];
        }
        if (state.editingNoteId) preserveEditRender(state.editingNoteId);
      });
    });

    pane.querySelectorAll('[data-cancel-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.editingNoteId = null;
        state.editingNoteTags = [];
        state.editingNoteBundles = [];
        state.pendingEditNoteFiles = [];
        state.removedEditNoteAttIds = [];
        renderPrivatePane();
      });
    });

    pane.querySelectorAll('[data-save-edit]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (state.uploadingNote) return;
        const id = btn.getAttribute('data-save-edit');
        const note = state.notes.find((n) => n.id === id);
        const title = document.getElementById(`edit-note-title-${id}`)?.value.trim() || '';
        const content = document.getElementById(`edit-note-textarea-${id}`)?.value.trim() || '';
        const remainingCount = (note?.attachments || []).filter((a) => !state.removedEditNoteAttIds.includes(a.id)).length;
        const queued = [...state.pendingEditNoteFiles];
        const nextBundles = [...state.editingNoteBundles];
        if (!content && !title && remainingCount === 0 && !queued.length && !nextBundles.length) {
          toast('Note cannot be completely empty.');
          return;
        }
        state.uploadingNote = true;
        btn.disabled = true;
        btn.textContent = 'Saving…';
        const removedIds = [...state.removedEditNoteAttIds];
        const nextTags = [...state.editingNoteTags];
        try {
          const frozenBundles = nextBundles.length ? await freezeBundlesAttachments(nextBundles) : [];
          const updatePayload = { title, content, tags: nextTags, updated_at: new Date().toISOString() };
          if (frozenBundles.length || (note?.messageBundles || []).length) {
            updatePayload.message_bundle = frozenBundles;
          }
          const { error } = await sb.from('private_notes').update(updatePayload).eq('id', id);
          if (error) throw error;

          if (removedIds.length && note) {
            const toDelete = (note.attachments || []).filter((a) => removedIds.includes(a.id));
            await sb.from('attachments').delete().in('id', removedIds);
            const paths = toDelete.map((a) => a.storagePath).filter(Boolean);
            if (paths.length) {
              await sb.storage.from('project-attachments').remove(paths).catch(() => {});
            }
          }
          if (queued.length) {
            await uploadQueuedAttachments(queued, { noteId: id });
          }

          state.editingNoteId = null;
          state.editingNoteTags = [];
          state.editingNoteBundles = [];
          state.pendingEditNoteFiles = [];
          state.removedEditNoteAttIds = [];
          await loadPrivateNotes(state.activeProject.id);
          toast('Private note updated');
        } catch (err) {
          toast(err.message || 'Could not update note');
        } finally {
          state.uploadingNote = false;
          renderPrivatePane();
        }
      });
    });

    pane.querySelectorAll('[data-delete-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-delete-note');
        const note = state.notes.find((n) => n.id === id);
        if (note) openDeleteNoteConfirmModal(note, { scope: 'workspace' });
      });
    });

    pane.querySelectorAll('[data-promote-note]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const note = state.notes.find((n) => n.id === btn.getAttribute('data-promote-note'));
        if (!note) return;
        const text = encodeSharedNoteMessage(note.title, note.content);
        const { data: msg, error } = await sb
          .from('messages')
          .insert({
            project_id: state.activeProject.id,
            author_id: state.user.id,
            content: text,
          })
          .select('id')
          .single();
        if (error) return toast(error.message);

        if (note.attachments && note.attachments.length) {
          for (const att of note.attachments) {
            try {
              const safeName = (att.filename || 'file').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
              const publicPath = `${state.activeProject.id}/${crypto.randomUUID()}_${safeName}`;
              const { error: cpErr } = await sb.storage.from('project-attachments').copy(att.storagePath, publicPath);
              if (!cpErr) {
                await sb.from('attachments').insert({
                  project_id: state.activeProject.id,
                  message_id: msg.id,
                  uploader_id: state.user.id,
                  filename: att.filename,
                  mime_type: att.mimeType,
                  size_bytes: att.sizeBytes,
                  storage_path: publicPath,
                });
              }
            } catch {}
          }
        }

        await loadDiscussion(state.activeProject.id);
        renderDiscussionPane();
        scrollMessagesToBottom();
        toast('Shared a copy to Project Discussion');
      });
    });
  }

  // ---- File Drag-and-Drop, Queue & Supabase Storage Upload ----
  function isFileDrag(e) {
    const types = Array.from(e.dataTransfer?.types || []);
    return types.includes('Files') && !types.includes('application/x-quokka-messages');
  }

  function inferMimeType(file) {
    if (file?.type && ALLOWED_MIMES.has(file.type)) return file.type;
    const ext = String(file?.name || '').toLowerCase().split('.').pop();
    const map = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      gif: 'image/gif',
      webp: 'image/webp',
      pdf: 'application/pdf',
    };
    return map[ext] || file?.type || '';
  }

  function bindFileDropZone(el, scope, { isInner = false } = {}) {
    if (!el || el.dataset.fileDropBound) return;
    el.dataset.fileDropBound = '1';
    let depth = 0;

    const clearAllOverlays = () => {
      document.querySelectorAll('.file-drop-active').forEach((n) => n.classList.remove('file-drop-active'));
    };

    el.addEventListener('dragenter', (e) => {
      if (!isFileDrag(e)) return;
      if (!isInner && e.target?.closest?.('[data-file-drop-inner]')) {
        el.classList.remove('file-drop-active');
        return;
      }
      e.preventDefault();
      if (isInner) e.stopPropagation();
      depth += 1;
      el.classList.add('file-drop-active');
    });

    el.addEventListener('dragover', (e) => {
      if (!isFileDrag(e)) return;
      if (!isInner && e.target?.closest?.('[data-file-drop-inner]')) {
        el.classList.remove('file-drop-active');
        return;
      }
      e.preventDefault();
      if (isInner) e.stopPropagation();
      e.dataTransfer.dropEffect = 'copy';
      el.classList.add('file-drop-active');
    });

    el.addEventListener('dragleave', (e) => {
      if (!isFileDrag(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0 || (e.relatedTarget && !el.contains(e.relatedTarget))) {
        depth = 0;
        el.classList.remove('file-drop-active');
      }
    });

    el.addEventListener('drop', (e) => {
      depth = 0;
      clearAllOverlays();
      if (!isFileDrag(e)) return;
      if (!isInner && e.target?.closest?.('[data-file-drop-inner]')) return;
      e.preventDefault();
      e.stopPropagation();
      const files = e.dataTransfer?.files;
      if (files && files.length) {
        queueFiles(files, scope);
      }
    });
  }

  function queueFiles(fileList, scope) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const target =
      scope === 'thread'
        ? state.pendingThreadFiles
        : scope === 'note'
          ? state.pendingNoteFiles
          : scope === 'note-edit'
            ? state.pendingEditNoteFiles
            : scope === 'all-note'
              ? state.allNotePendingFiles
              : state.pendingChatFiles;
    for (const file of files) {
      if (target.length >= 6) { toast('Up to 6 attachments per item.'); break; }
      const mime = inferMimeType(file);
      if (!ALLOWED_MIMES.has(mime)) {
        toast(`Unsupported file "${file.name}". Only PNG, JPEG, GIF, WebP, and PDF are allowed.`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        toast(`"${file.name}" exceeds the 10 MB limit.`);
        continue;
      }
      target.push({
        tempId: `tmp_${Math.random().toString(36).slice(2, 9)}`,
        file,
        mimeType: mime,
        previewUrl: mime.startsWith('image/') ? URL.createObjectURL(file) : '',
      });
    }

    if (scope === 'all-note') {
      const prevTitle = document.getElementById('all-note-title-input')?.value || '';
      const prevText = document.getElementById('all-note-body-input')?.value || '';
      render();
      const tEl = document.getElementById('all-note-title-input');
      const bEl = document.getElementById('all-note-body-input');
      if (tEl) tEl.value = prevTitle;
      if (bEl) { bEl.value = prevText; bEl.focus(); }
      return;
    }

    if (scope === 'note') {
      const prevTitle = document.getElementById('quick-note-title-input')?.value || '';
      const prevText = document.getElementById('quick-note-input')?.value || '';
      renderPrivatePane();
      const tEl = document.getElementById('quick-note-title-input');
      const bEl = document.getElementById('quick-note-input');
      if (tEl) tEl.value = prevTitle;
      if (bEl) { bEl.value = prevText; bEl.focus(); }
      return;
    }

    if (scope === 'note-edit' && state.editingNoteId) {
      const id = state.editingNoteId;
      const prevTitle = document.getElementById(`edit-note-title-${id}`)?.value || '';
      const prevText = document.getElementById(`edit-note-textarea-${id}`)?.value || '';
      const prevScroll = document.getElementById('notes-list')?.scrollTop;
      renderPrivatePane();
      const tEl = document.getElementById(`edit-note-title-${id}`);
      const bEl = document.getElementById(`edit-note-textarea-${id}`);
      if (tEl) tEl.value = prevTitle;
      if (bEl) { bEl.value = prevText; bEl.focus(); }
      if (typeof prevScroll === 'number') {
        const nextList = document.getElementById('notes-list');
        if (nextList) nextList.scrollTop = prevScroll;
      }
      return;
    }

    const prevText = scope === 'thread'
      ? document.getElementById('thread-reply-input')?.value || ''
      : document.getElementById('chat-message-input')?.value || '';
    renderDiscussionPane();
    const restored = scope === 'thread'
      ? document.getElementById('thread-reply-input')
      : document.getElementById('chat-message-input');
    if (restored) { restored.value = prevText; restored.focus(); }
  }

  async function uploadQueuedAttachments(queued, { messageId = null, replyId = null, noteId = null, projectId = undefined }) {
    const pid = projectId !== undefined ? projectId : state.activeProject?.id || null;
    if (!noteId && !pid) throw new Error('No target project selected for attachment upload.');
    for (const item of queued) {
      const f = item.file;
      const mime = item.mimeType || inferMimeType(f) || 'application/octet-stream';
      const safeName = (f.name || (mime === 'application/pdf' ? 'document.pdf' : 'image.png'))
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 100);
      const storagePath = noteId
        ? `${pid || 'general'}/private/${state.user.id}/${crypto.randomUUID()}_${safeName}`
        : `${pid}/${crypto.randomUUID()}_${safeName}`;
      const { error: upErr } = await sb.storage
        .from('project-attachments')
        .upload(storagePath, f, { contentType: mime, upsert: false });
      if (upErr) throw upErr;

      const row = {
        project_id: pid,
        message_id: messageId,
        reply_id: replyId,
        uploader_id: state.user.id,
        filename: f.name || safeName,
        mime_type: mime,
        size_bytes: f.size,
        storage_path: storagePath,
      };
      if (noteId) row.note_id = noteId;
      const { error: dbErr } = await sb.from('attachments').insert(row);
      if (dbErr) throw dbErr;
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    }
  }

  function findAttachmentById(attId) {
    for (const m of state.messages) {
      const hit = (m.attachments || []).find((a) => a.id === attId);
      if (hit) return hit;
      for (const r of m.replies || []) {
        const rHit = (r.attachments || []).find((a) => a.id === attId);
        if (rHit) return rHit;
      }
    }
    for (const n of state.notes) {
      const nHit = (n.attachments || []).find((a) => a.id === attId);
      if (nHit) return nHit;
    }
    for (const n of state.allNotes) {
      const aHit = (n.attachments || []).find((a) => a.id === attId);
      if (aHit) return aHit;
    }
    return null;
  }

  function openAttachmentPreviewModal(att) {
    const isImg = att.mimeType.startsWith('image/');
    showModal(`
      <div class="modal-card preview-modal" role="dialog" aria-modal="true" aria-label="${esc(att.filename)}">
        <div class="modal-header">
          <div style="min-width:0;">
            <h3 style="font-size:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(att.filename)}</h3>
            <div class="mono" style="font-size:11px;color:var(--ink-muted);">${esc(att.mimeType)} · ${esc(formatBytes(att.sizeBytes))}</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
            <a class="btn btn-secondary btn-sm" href="${esc(att.url)}" target="_blank" rel="noopener" download="${esc(att.filename)}">${icons.download} Download / Open</a>
            <button type="button" class="btn btn-icon" data-close-modal>${icons.close}</button>
          </div>
        </div>
        <div class="preview-modal-body">
          ${isImg ? `<img src="${esc(att.url)}" alt="${esc(att.filename)}" />` : `<iframe src="${esc(att.url)}" title="${esc(att.filename)}"></iframe>`}
        </div>
      </div>
    `);
  }

  function bindDiscussionPaneEvents() {
    const preserveScrollRender = (listId) => {
      const prevScroll = document.getElementById(listId)?.scrollTop;
      renderDiscussionPane();
      if (typeof prevScroll === 'number') {
        const nextEl = document.getElementById(listId);
        if (nextEl) nextEl.scrollTop = prevScroll;
      }
    };

    const toggleSelectMessage = (msgId) => {
      if (!msgId) return;
      state.selectedMessageIds = state.selectedMessageIds.includes(msgId)
        ? state.selectedMessageIds.filter((id) => id !== msgId)
        : [...state.selectedMessageIds, msgId];
      preserveScrollRender('messages-list');
    };

    const attachDragPayload = (e, ids) => {
      if (!ids || !ids.length || !e.dataTransfer) return;
      e.dataTransfer.setData('application/x-quokka-messages', JSON.stringify(ids));
      e.dataTransfer.effectAllowed = 'copy';
      const ghost = document.createElement('div');
      ghost.textContent = `${ids.length} ${ids.length === 1 ? 'message' : 'messages'} → Private Note`;
      ghost.style.cssText =
        'position:fixed;top:-9999px;left:-9999px;padding:7px 13px;border-radius:999px;background:#1F4E46;color:#fff;font-family:Inter,sans-serif;font-size:12.5px;font-weight:600;box-shadow:0 6px 18px rgba(0,0,0,0.2);';
      document.body.appendChild(ghost);
      e.dataTransfer.setDragImage(ghost, 20, 16);
      setTimeout(() => ghost.remove(), 0);
    };

    const showMessageContextMenu = (e, msg) => {
      e.preventDefault();
      closeContextMenu();
      const isSelected = state.selectedMessageIds.includes(msg.id);
      const isOwn = msg.author.id === state.user.id;
      const stageIds = isSelected && state.selectedMessageIds.length > 1 ? [...state.selectedMessageIds] : [msg.id];
      const stageLabel =
        stageIds.length > 1 ? `Link ${stageIds.length} selected to Private Note` : 'Link to Private Note';

      const menu = document.createElement('div');
      menu.id = 'msg-context-menu';
      menu.className = 'msg-context-menu';
      menu.setAttribute('role', 'menu');
      menu.innerHTML = `
        <button type="button" class="msg-ctx-item primary" data-ctx-action="select">
          ${icons.checkSquare} <span>${isSelected ? 'Deselect message' : 'Select message(s)'}</span>
        </button>
        <button type="button" class="msg-ctx-item primary" data-ctx-action="stage">
          ${icons.link} <span>${esc(stageLabel)}</span>
        </button>
        <div class="msg-ctx-divider"></div>
        <button type="button" class="msg-ctx-item" data-ctx-action="pin">
          ${icons.pin} <span>${msg.pinned ? 'Unpin message' : 'Pin message'}</span>
        </button>
        <button type="button" class="msg-ctx-item" data-ctx-action="thread">
          ${icons.branch} <span>${msg.thread ? 'Open Thread' : 'Reply in Thread'}</span>
        </button>
        ${
          isOwn
            ? `<button type="button" class="msg-ctx-item" data-ctx-action="edit">
                ${icons.edit} <span>Edit message</span>
              </button>
              <button type="button" class="msg-ctx-item danger" data-ctx-action="delete">
                ${icons.trash} <span>Delete message</span>
              </button>`
            : ''
        }
      `;
      document.body.appendChild(menu);

      const rect = menu.getBoundingClientRect();
      const x = Math.min(e.clientX, window.innerWidth - rect.width - 10);
      const y = Math.min(e.clientY, window.innerHeight - rect.height - 10);
      menu.style.left = `${Math.max(8, x)}px`;
      menu.style.top = `${Math.max(8, y)}px`;

      menu.querySelector('[data-ctx-action="select"]')?.addEventListener('click', () => {
        closeContextMenu();
        toggleSelectMessage(msg.id);
      });
      menu.querySelector('[data-ctx-action="stage"]')?.addEventListener('click', () => {
        closeContextMenu();
        stageMessagesToNoteComposer(stageIds);
      });
      menu.querySelector('[data-ctx-action="pin"]')?.addEventListener('click', async () => {
        closeContextMenu();
        const nextPinned = !msg.pinned;
        const { error } = await sb.from('messages').update({ pinned: nextPinned }).eq('id', msg.id);
        if (error) return toast(error.message || 'Could not update pin');
        await loadDiscussion(state.activeProject.id);
        preserveScrollRender('messages-list');
        toast(nextPinned ? 'Message pinned to project' : 'Message unpinned');
      });
      menu.querySelector('[data-ctx-action="thread"]')?.addEventListener('click', () => {
        closeContextMenu();
        if (msg.thread) openThread(msg.id);
        else openStartThreadModal(msg);
      });
      menu.querySelector('[data-ctx-action="edit"]')?.addEventListener('click', () => {
        closeContextMenu();
        state.selectedMessageIds = [];
        state.editingMessageId = msg.id;
        state.editingReplyId = null;
        preserveScrollRender('messages-list');
        const ta = document.getElementById(`edit-msg-input-${msg.id}`);
        if (ta) {
          ta.focus();
          ta.setSelectionRange(ta.value.length, ta.value.length);
        }
      });
      menu.querySelector('[data-ctx-action="delete"]')?.addEventListener('click', () => {
        closeContextMenu();
        openDeleteMessageConfirmModal(msg, { isReply: false });
      });
    };

    document.getElementById('btn-stage-selected-msgs')?.addEventListener('click', () => {
      stageMessagesToNoteComposer(state.selectedMessageIds);
    });
    document.getElementById('btn-clear-selected-msgs')?.addEventListener('click', () => {
      state.selectedMessageIds = [];
      preserveScrollRender('messages-list');
    });
    document.getElementById('msg-selection-bar')?.addEventListener('dragstart', (e) => {
      attachDragPayload(e, state.selectedMessageIds);
    });

    const msgListEl = document.getElementById('messages-list');
    msgListEl?.querySelectorAll('.message-row[data-message-id]').forEach((row) => {
      const msgId = row.getAttribute('data-message-id');
      row.addEventListener('contextmenu', (e) => {
        if (state.editingMessageId === msgId) return;
        const msg = state.messages.find((m) => m.id === msgId);
        if (msg) showMessageContextMenu(e, msg);
      });
      row.addEventListener('click', (e) => {
        if (!state.selectedMessageIds.length) return;
        if (e.target.closest('button, a, input, textarea, [data-open-thread]')) return;
        toggleSelectMessage(msgId);
      });
      row.addEventListener('dragstart', (e) => {
        if (state.editingMessageId === msgId) { e.preventDefault(); return; }
        closeContextMenu();
        const ids = state.selectedMessageIds.includes(msgId) ? state.selectedMessageIds : [msgId];
        attachDragPayload(e, ids);
      });
    });

    msgListEl?.querySelectorAll('[data-toggle-select-msg]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleSelectMessage(el.getAttribute('data-toggle-select-msg'));
      });
    });

    const openPinned = () => {
      closeContextMenu();
      state.showPinnedDrawer = true;
      state.showAllThreadsIndex = false;
      state.activeThreadMessageId = null;
      state.editingMessageId = null;
      state.editingReplyId = null;
      state.selectedMessageIds = [];
      renderDiscussionPane();
    };

    document.getElementById('btn-pinned-messages')?.addEventListener('click', openPinned);
    document.getElementById('btn-pinned-summary-bar')?.addEventListener('click', openPinned);
    document.getElementById('btn-close-pinned-drawer')?.addEventListener('click', () => {
      state.showPinnedDrawer = false;
      renderDiscussionPane();
    });

    document.getElementById('btn-all-threads')?.addEventListener('click', () => {
      closeContextMenu();
      state.showAllThreadsIndex = true;
      state.showPinnedDrawer = false;
      state.activeThreadMessageId = null;
      state.editingMessageId = null;
      state.editingReplyId = null;
      state.selectedMessageIds = [];
      renderDiscussionPane();
    });
    document.getElementById('btn-close-threads-index')?.addEventListener('click', () => {
      state.showAllThreadsIndex = false;
      renderDiscussionPane();
    });

    document.querySelectorAll('[data-pin-msg]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const msgId = btn.getAttribute('data-pin-msg');
        const msg = state.messages.find((m) => m.id === msgId);
        if (!msg) return;
        const nextPinned = !msg.pinned;
        const { error } = await sb.from('messages').update({ pinned: nextPinned }).eq('id', msgId);
        if (error) return toast(error.message || 'Could not update pin');
        await loadDiscussion(state.activeProject.id);
        preserveScrollRender('messages-list');
        toast(nextPinned ? 'Message pinned to project' : 'Message unpinned');
      });
    });

    document.querySelectorAll('[data-jump-msg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const msgId = btn.getAttribute('data-jump-msg');
        state.showPinnedDrawer = false;
        state.showAllThreadsIndex = false;
        state.activeThreadMessageId = null;
        renderDiscussionPane();
        const target = document.querySelector(`[data-message-id="${CSS.escape(msgId)}"]`);
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          target.classList.remove('msg-jump-flash');
          void target.offsetWidth;
          target.classList.add('msg-jump-flash');
          setTimeout(() => target.classList.remove('msg-jump-flash'), 1900);
        }
      });
    });

    const saveMessageEdit = async (msgId) => {
      const msg = state.messages.find((m) => m.id === msgId);
      const input = document.getElementById(`edit-msg-input-${msgId}`);
      if (!msg || !input) return;
      const titleInput = document.getElementById(`edit-msg-note-title-${msgId}`);
      const isShared = Boolean(parseSharedNoteMessage(msg.content));
      const rawBody = input.value.trim();
      const rawTitle = titleInput ? titleInput.value.trim() : '';
      const nextContent = isShared ? encodeSharedNoteMessage(rawTitle, rawBody) : rawBody;
      const isEmpty = isShared ? !rawTitle && !rawBody : !rawBody;
      if (isEmpty && (!msg.attachments || !msg.attachments.length)) {
        toast('Message cannot be empty.');
        input.focus();
        return;
      }
      if (nextContent === (msg.content || '').trim()) {
        state.editingMessageId = null;
        preserveScrollRender('messages-list');
        return;
      }
      const { error } = await sb
        .from('messages')
        .update({ content: nextContent, edited_at: new Date().toISOString() })
        .eq('id', msgId)
        .eq('author_id', state.user.id);
      if (error) return toast(error.message || 'Could not save edit');
      state.editingMessageId = null;
      await loadDiscussion(state.activeProject.id);
      preserveScrollRender('messages-list');
      toast('Message updated');
    };

    document.querySelectorAll('[data-edit-msg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const msgId = btn.getAttribute('data-edit-msg');
        state.editingMessageId = msgId;
        state.editingReplyId = null;
        preserveScrollRender('messages-list');
        const ta = document.getElementById(`edit-msg-input-${msgId}`);
        if (ta) {
          ta.focus();
          ta.setSelectionRange(ta.value.length, ta.value.length);
        }
      });
    });

    document.querySelectorAll('[data-delete-msg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const msgId = btn.getAttribute('data-delete-msg');
        const msg = state.messages.find((m) => m.id === msgId);
        if (msg) openDeleteMessageConfirmModal(msg, { isReply: false });
      });
    });

    document.querySelectorAll('[data-cancel-edit-msg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.editingMessageId = null;
        preserveScrollRender('messages-list');
      });
    });

    document.querySelectorAll('[data-save-edit-msg]').forEach((btn) => {
      btn.addEventListener('click', () => saveMessageEdit(btn.getAttribute('data-save-edit-msg')));
    });

    document.querySelectorAll('[data-edit-msg-textarea]').forEach((ta) => {
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          state.editingMessageId = null;
          preserveScrollRender('messages-list');
        } else if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          saveMessageEdit(ta.getAttribute('data-edit-msg-textarea'));
        }
      });
    });

    const saveReplyEdit = async (replyId) => {
      const rep = state.activeThreadReplies.find((r) => r.id === replyId);
      const input = document.getElementById(`edit-reply-input-${replyId}`);
      if (!rep || !input) return;
      const nextContent = input.value.trim();
      if (!nextContent && (!rep.attachments || !rep.attachments.length)) {
        toast('Reply cannot be empty.');
        input.focus();
        return;
      }
      if (nextContent === (rep.content || '').trim()) {
        state.editingReplyId = null;
        preserveScrollRender('thread-replies-list');
        return;
      }
      const { error } = await sb
        .from('thread_replies')
        .update({ content: nextContent, edited_at: new Date().toISOString() })
        .eq('id', replyId)
        .eq('author_id', state.user.id);
      if (error) return toast(error.message || 'Could not save reply edit');
      state.editingReplyId = null;
      await loadDiscussion(state.activeProject.id);
      preserveScrollRender('thread-replies-list');
      toast('Reply updated');
    };

    document.querySelectorAll('[data-edit-reply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const replyId = btn.getAttribute('data-edit-reply');
        state.editingReplyId = replyId;
        state.editingMessageId = null;
        preserveScrollRender('thread-replies-list');
        const ta = document.getElementById(`edit-reply-input-${replyId}`);
        if (ta) {
          ta.focus();
          ta.setSelectionRange(ta.value.length, ta.value.length);
        }
      });
    });

    document.querySelectorAll('[data-delete-reply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const replyId = btn.getAttribute('data-delete-reply');
        const rep = state.activeThreadReplies.find((r) => r.id === replyId);
        if (rep) openDeleteMessageConfirmModal(rep, { isReply: true });
      });
    });

    document.querySelectorAll('[data-cancel-edit-reply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.editingReplyId = null;
        preserveScrollRender('thread-replies-list');
      });
    });

    document.querySelectorAll('[data-save-edit-reply]').forEach((btn) => {
      btn.addEventListener('click', () => saveReplyEdit(btn.getAttribute('data-save-edit-reply')));
    });

    document.querySelectorAll('[data-edit-reply-textarea]').forEach((ta) => {
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          state.editingReplyId = null;
          preserveScrollRender('thread-replies-list');
        } else if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          saveReplyEdit(ta.getAttribute('data-edit-reply-textarea'));
        }
      });
    });

    document.querySelectorAll('[data-save-reply-to-notes]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rep = state.activeThreadReplies.find((r) => r.id === btn.getAttribute('data-save-reply-to-notes'));
        if (!rep) return;
        const parent = state.messages.find((m) => m.id === state.activeThreadMessageId);
        const threadTitle = parent?.thread?.title || '';
        stageConversationToNote([snapshotRawMessage(rep)], { threadTitle });
      });
    });

    const chatFileInput = document.getElementById('chat-file-input');
    document.getElementById('btn-attach-chat')?.addEventListener('click', () => chatFileInput?.click());
    chatFileInput?.addEventListener('change', (e) => queueFiles(e.target.files, 'chat'));

    const threadFileInput = document.getElementById('thread-file-input');
    document.getElementById('btn-attach-thread')?.addEventListener('click', () => threadFileInput?.click());
    threadFileInput?.addEventListener('change', (e) => queueFiles(e.target.files, 'thread'));

    const discussionPane = document.getElementById('pane-discussion');
    bindFileDropZone(discussionPane, 'chat');
    const activeThreadDrawer = document.getElementById('active-thread-drawer');
    if (activeThreadDrawer) bindFileDropZone(activeThreadDrawer, 'thread', { isInner: true });
    discussionPane?.querySelectorAll('[data-remove-pending]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-remove-pending');
        const scope = btn.getAttribute('data-pending-scope');
        if (scope === 'thread') state.pendingThreadFiles = state.pendingThreadFiles.filter((a) => a.tempId !== id);
        else state.pendingChatFiles = state.pendingChatFiles.filter((a) => a.tempId !== id);
        renderDiscussionPane();
      });
    });

    discussionPane?.querySelectorAll('[data-preview-att]').forEach((el) => {
      el.addEventListener('click', () => {
        const att = findAttachmentById(el.getAttribute('data-preview-att'));
        if (att) openAttachmentPreviewModal(att);
      });
    });

    const chatInput = document.getElementById('chat-message-input');
    chatInput?.addEventListener('paste', (e) => {
      const files = Array.from(e.clipboardData?.files || []);
      if (files.length) { e.preventDefault(); queueFiles(files, 'chat'); }
    });

    const sendChat = async () => {
      if (state.uploading) return;
      const content = chatInput?.value.trim() || '';
      const queued = [...state.pendingChatFiles];
      if (!content && !queued.length) return;
      state.uploading = true;
      state.pendingChatFiles = [];
      chatInput.value = '';
      renderDiscussionPane();
      try {
        const { data: msg, error } = await sb
          .from('messages')
          .insert({ project_id: state.activeProject.id, author_id: state.user.id, content })
          .select('id')
          .single();
        if (error) throw error;
        if (queued.length) await uploadQueuedAttachments(queued, { messageId: msg.id });
        await loadDiscussion(state.activeProject.id);
      } catch (err) {
        toast(err.message || 'Failed to send message');
      } finally {
        state.uploading = false;
        renderDiscussionPane();
        scrollMessagesToBottom();
        document.getElementById('chat-message-input')?.focus();
      }
    };

    document.getElementById('btn-send-message')?.addEventListener('click', sendChat);
    chatInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); }
    });

    document.querySelectorAll('[data-react-msg]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const msgId = btn.getAttribute('data-react-msg');
        const emoji = btn.getAttribute('data-react-emoji');
        const msg = state.messages.find((m) => m.id === msgId);
        const already = (msg?.reactions || []).some((r) => r.emoji === emoji && r.userIds.includes(state.user.id));
        if (already) {
          await sb.from('message_reactions').delete().match({ message_id: msgId, user_id: state.user.id, emoji });
        } else {
          await sb.from('message_reactions').insert({
            message_id: msgId,
            project_id: state.activeProject.id,
            user_id: state.user.id,
            emoji,
          });
        }
        await loadDiscussion(state.activeProject.id);
        preserveScrollRender('messages-list');
      });
    });

    document.querySelectorAll('[data-open-thread]').forEach((el) => {
      const open = () => openThread(el.getAttribute('data-open-thread'));
      el.addEventListener('click', open);
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });

    document.querySelectorAll('[data-start-thread]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const msg = state.messages.find((m) => m.id === btn.getAttribute('data-start-thread'));
        if (!msg) return;
        if (msg.thread) openThread(msg.id);
        else openStartThreadModal(msg);
      });
    });

    document.querySelectorAll('[data-save-to-notes]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const msgId = btn.getAttribute('data-save-to-notes');
        if (msgId) stageMessagesToNoteComposer([msgId]);
      });
    });

    document.getElementById('btn-close-thread')?.addEventListener('click', () => {
      state.activeThreadMessageId = null;
      state.activeThreadReplies = [];
      state.pendingThreadFiles = [];
      state.editingReplyId = null;
      renderDiscussionPane();
    });

    document.getElementById('btn-link-entire-thread')?.addEventListener('click', () => {
      const parent = state.messages.find((m) => m.id === state.activeThreadMessageId);
      if (!parent) return;
      const snaps = [snapshotRawMessage(parent), ...state.activeThreadReplies.map(snapshotRawMessage)];
      stageConversationToNote(snaps, { threadTitle: parent.thread?.title || '' });
    });

    document.getElementById('btn-rename-thread')?.addEventListener('click', () => {
      const parent = state.messages.find((m) => m.id === state.activeThreadMessageId);
      if (parent) openStartThreadModal(parent, true);
    });

    const threadInput = document.getElementById('thread-reply-input');
    threadInput?.addEventListener('paste', (e) => {
      const files = Array.from(e.clipboardData?.files || []);
      if (files.length) { e.preventDefault(); queueFiles(files, 'thread'); }
    });

    const sendReply = async () => {
      if (state.uploading || !state.activeThreadMessageId) return;
      const content = threadInput?.value.trim() || '';
      const queued = [...state.pendingThreadFiles];
      if (!content && !queued.length) return;
      state.uploading = true;
      state.pendingThreadFiles = [];
      threadInput.value = '';
      renderDiscussionPane();
      try {
        const { data: rep, error } = await sb
          .from('thread_replies')
          .insert({
            message_id: state.activeThreadMessageId,
            project_id: state.activeProject.id,
            author_id: state.user.id,
            content,
          })
          .select('id')
          .single();
        if (error) throw error;
        if (queued.length) await uploadQueuedAttachments(queued, { replyId: rep.id });
        await loadDiscussion(state.activeProject.id);
      } catch (err) {
        toast(err.message || 'Failed to send reply');
      } finally {
        state.uploading = false;
        renderDiscussionPane();
        scrollThreadToBottom();
        document.getElementById('thread-reply-input')?.focus();
      }
    };

    document.getElementById('btn-send-thread-reply')?.addEventListener('click', sendReply);
    threadInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendReply(); }
    });
  }

  function openThread(messageId) {
    state.showAllThreadsIndex = false;
    state.showPinnedDrawer = false;
    state.editingMessageId = null;
    state.editingReplyId = null;
    state.activeThreadMessageId = messageId;
    const parent = state.messages.find((m) => m.id === messageId);
    state.activeThreadReplies = parent ? parent.replies : [];
    renderDiscussionPane();
    scrollThreadToBottom();
    document.getElementById('thread-reply-input')?.focus();
  }

  // =========================================================================
  // MODALS
  // =========================================================================
  function closeModal() { document.getElementById('modal-root').innerHTML = ''; }
  function showModal(html) {
    const root = document.getElementById('modal-root');
    root.innerHTML = `<div class="modal-backdrop" id="modal-backdrop">${html}</div>`;
    document.getElementById('modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-backdrop') closeModal();
    });
    root.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', closeModal));
  }

  function getAvailableProjectCategories() {
    const seen = new Map();
    const add = (val) => {
      const clean = String(val || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) seen.set(key, clean);
    };
    PROJECT_TAGS.forEach(add);
    (state.projects || []).forEach((p) => add(p.tag));
    if (state.activeProject?.tag) add(state.activeProject.tag);
    return Array.from(seen.values());
  }

  function renderCategoryPickerHtml(inputId, selectedValue, categories) {
    const current = String(selectedValue || '').trim();
    const listId = `${inputId}-list`;
    return `
      <input
        id="${esc(inputId)}"
        class="input"
        list="${esc(listId)}"
        value="${esc(current)}"
        placeholder="Type a custom category or select one below…"
        maxlength="48"
        autocomplete="off"
        required
      />
      <datalist id="${esc(listId)}">
        ${categories.map((c) => `<option value="${esc(c)}"></option>`).join('')}
      </datalist>
      <div class="category-chip-row" data-cat-chips="${esc(inputId)}" aria-label="Existing categories">
        ${categories
          .map(
            (c) =>
              `<button type="button" class="category-chip ${c.toLowerCase() === current.toLowerCase() ? 'active' : ''}" data-pick-cat="${esc(c)}">${esc(c)}</button>`
          )
          .join('')}
      </div>
      <span class="field-hint">Select an existing category or type any new category name.</span>
    `;
  }

  function bindCategoryPicker(inputId) {
    const input = document.getElementById(inputId);
    const chipRow = document.querySelector(`[data-cat-chips="${inputId}"]`);
    if (!input || !chipRow) return;

    const syncActive = () => {
      const cur = input.value.trim().toLowerCase();
      chipRow.querySelectorAll('[data-pick-cat]').forEach((btn) => {
        const val = (btn.getAttribute('data-pick-cat') || '').trim().toLowerCase();
        btn.classList.toggle('active', Boolean(cur) && val === cur);
      });
    };

    chipRow.querySelectorAll('[data-pick-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        input.value = btn.getAttribute('data-pick-cat') || '';
        syncActive();
        input.focus();
      });
    });

    input.addEventListener('input', syncActive);
    syncActive();
  }

  function openNewProjectModal() {
    const categories = getAvailableProjectCategories();
    const defaultCat = categories[0] || 'Research';
    showModal(`
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>Start a New Project</h3>
          <button type="button" class="btn btn-icon" data-close-modal>${icons.close}</button>
        </div>
        <form id="new-project-form">
          <div class="modal-body">
            <div class="field">
              <label for="np-title">Project Title</label>
              <input id="np-title" class="input" placeholder="e.g. Neural Correlates of Metaphor Comprehension" required />
            </div>
            <div class="field">
              <label for="np-tag">Category</label>
              ${renderCategoryPickerHtml('np-tag', defaultCat, categories)}
            </div>
            <div class="field">
              <label for="np-desc">Research Question / Abstract (optional)</label>
              <textarea id="np-desc" class="textarea" placeholder="Brief overview of goals, datasets, or timeline..."></textarea>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
            <button type="submit" class="btn btn-primary">Create Project</button>
          </div>
        </form>
      </div>
    `);
    bindCategoryPicker('np-tag');
    document.getElementById('np-title')?.focus();
    document.getElementById('new-project-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = document.getElementById('np-title').value.trim();
      const tag = document.getElementById('np-tag').value.trim() || 'Research';
      const description = document.getElementById('np-desc').value.trim();
      const { data, error } = await sb
        .from('projects')
        .insert({ title, tag, description, owner_id: state.user.id })
        .select('id, title')
        .single();
      if (error) return toast(error.message);
      closeModal();
      toast(`Created "${data.title}"`);
      await openProject(data.id);
    });
  }

  function openEditProjectModal() {
    const p = state.activeProject;
    const isOwner = p.ownerId === state.user.id;
    const owner = (p.members || []).find((m) => m.id === p.ownerId) || {
      id: p.ownerId,
      userCode: '',
      name: 'Project Owner',
      avatarColor: '#1F4E46',
    };

    if (!isOwner) {
      showModal(`
        <div class="modal-card" role="dialog" aria-modal="true" aria-label="Project README">
          <div class="modal-header">
            <div style="display:flex;align-items:center;gap:8px;">
              <h3>Project README</h3>
              <span class="id-badge">Read-only</span>
            </div>
            <button type="button" class="btn btn-icon" data-close-modal>${icons.close}</button>
          </div>
          <div class="modal-body">
            <div class="project-readme-meta">
              <span class="tag-chip shared">${esc(p.tag)}</span>
              <div class="project-card-owner">
                ${avatarHtml(owner, 20)}
                <span>Owner:</span>
                <span class="project-card-owner-name">${esc(owner.name)}</span>
                ${owner.userCode ? `<span class="project-card-owner-id">· ${esc(owner.userCode)}</span>` : ''}
              </div>
            </div>
            <h2 class="project-readme-title">${esc(p.title)}</h2>
            <div class="project-readme-box">
              <div class="project-readme-label">Abstract / Description</div>
              ${
                p.description
                  ? `<div class="project-readme-desc">${esc(p.description)}</div>`
                  : `<div class="project-readme-empty">No description added by the project owner yet.</div>`
              }
            </div>
          </div>
          <div class="modal-footer" style="justify-content:space-between;">
            <button type="button" id="btn-readme-leave-project" class="btn btn-danger btn-sm">Leave Project</button>
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="font-size:11.5px;color:var(--ink-muted);">Read-only</span>
              <button type="button" class="btn btn-primary btn-sm" data-close-modal>Close</button>
            </div>
          </div>
        </div>
      `);
      document.getElementById('btn-readme-leave-project')?.addEventListener('click', () => {
        openLeaveProjectConfirmModal(p, { fromWorkspace: true });
      });
      return;
    }

    const categories = getAvailableProjectCategories();
    showModal(`
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="Edit project details">
        <div class="modal-header">
          <h3>Project Details</h3>
          <button type="button" class="btn btn-icon" data-close-modal>${icons.close}</button>
        </div>
        <form id="edit-project-form">
          <div class="modal-body">
            <div class="field">
              <label for="ep-title">Project Title</label>
              <input id="ep-title" class="input" value="${esc(p.title)}" required />
            </div>
            <div class="field">
              <label for="ep-tag">Category</label>
              ${renderCategoryPickerHtml('ep-tag', p.tag || 'Research', categories)}
            </div>
            <div class="field">
              <label for="ep-desc">Abstract / Description</label>
              <textarea id="ep-desc" class="textarea">${esc(p.description)}</textarea>
            </div>
          </div>
          <div class="modal-footer" style="justify-content:space-between;">
            <button type="button" id="btn-delete-project" class="btn btn-danger btn-sm">Delete Project</button>
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
              <button type="submit" class="btn btn-primary">Save</button>
            </div>
          </div>
        </form>
      </div>
    `);
    bindCategoryPicker('ep-tag');
    document.getElementById('edit-project-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = document.getElementById('ep-title').value.trim();
      const tag = document.getElementById('ep-tag').value.trim() || 'Research';
      const description = document.getElementById('ep-desc').value.trim();
      const { error } = await sb
        .from('projects')
        .update({ title, tag, description, updated_at: new Date().toISOString() })
        .eq('id', p.id)
        .eq('owner_id', state.user.id);
      if (error) return toast(error.message);
      await loadProjectDetails(p.id);
      closeModal();
      renderWorkspaceHeader();
      toast('Project updated');
    });
    document.getElementById('btn-delete-project')?.addEventListener('click', () => {
      openDeleteProjectsConfirmModal([p], { fromWorkspace: true });
    });
  }

  function openMembersModal() {
    const renderBody = () => {
      const p = state.activeProject;
      const isOwner = p.ownerId === state.user.id;
      showModal(`
        <div class="modal-card" role="dialog" aria-modal="true">
          <div class="modal-header">
            <h3>Project Collaborators</h3>
            <button type="button" class="btn btn-icon" data-close-modal>${icons.close}</button>
          </div>
          <div class="modal-body">
            <div class="field">
              <label for="add-member-id-input">Add Collaborator by User ID</label>
              <div style="display:flex;gap:8px;">
                <input id="add-member-id-input" class="input mono" placeholder="Enter User ID (e.g. AC-4821)" />
                <button type="button" id="btn-add-member-submit" class="btn btn-primary">Add</button>
              </div>
              <span class="field-hint">Collaborators share Discussion, Threads &amp; Files while keeping their own Private Notes (随手记).</span>
            </div>
            <div id="member-lookup-feedback"></div>
            <div class="field">
              <label>Current Members (${p.members.length})</label>
              <div style="display:flex;flex-direction:column;gap:8px;max-height:240px;overflow-y:auto;">
                ${p.members
                  .map(
                    (m) => `
                  <div class="member-row">
                    <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                      ${avatarHtml(m, 30)}
                      <div style="min-width:0;">
                        <div style="font-size:13px;font-weight:600;">${esc(m.name)} ${m.id === state.user.id ? '<span style="color:var(--ink-muted);font-weight:400;">(you)</span>' : ''}</div>
                        <div style="font-size:11.5px;color:var(--ink-muted);">${esc(m.affiliation || 'Researcher')}</div>
                      </div>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;">
                      <span class="id-badge">${esc(m.userCode)}</span>
                      ${m.role === 'owner' ? `<span class="tag-chip">Owner</span>` : ''}
                      ${
                        m.role !== 'owner' && (isOwner || m.id === state.user.id)
                          ? `<button type="button" class="btn btn-icon" data-remove-member="${esc(m.id)}" title="${m.id === state.user.id ? 'Leave project' : 'Remove member'}">${icons.close}</button>`
                          : ''
                      }
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>
            </div>
          </div>
          <div class="modal-footer" style="${isOwner ? '' : 'justify-content:space-between;'}">
            ${!isOwner ? `<button type="button" id="btn-members-leave-project" class="btn btn-danger btn-sm">Leave Project</button>` : ''}
            <button type="button" class="btn btn-secondary" data-close-modal>Done</button>
          </div>
        </div>
      `);

      const input = document.getElementById('add-member-id-input');
      const feedback = document.getElementById('member-lookup-feedback');
      let lookupTimer = null;
      input?.focus();
      input?.addEventListener('input', () => {
        clearTimeout(lookupTimer);
        const val = input.value.trim();
        if (val.length < 3) { feedback.innerHTML = ''; return; }
        lookupTimer = setTimeout(async () => {
          const { data } = await sb.rpc('lookup_profile_by_code', { p_code: val });
          const hit = Array.isArray(data) ? data[0] : data;
          if (!hit) {
            feedback.innerHTML = `<div style="font-size:12px;color:var(--ink-muted);">No researcher found with ID <span class="mono">${esc(val.toUpperCase())}</span></div>`;
            return;
          }
          const user = mapProfile(hit);
          const already = state.activeProject.members.some((m) => m.id === user.id);
          feedback.innerHTML = `
            <div class="lookup-preview">
              <div style="display:flex;align-items:center;gap:9px;">
                ${avatarHtml(user, 26)}
                <div>
                  <div style="font-size:13px;font-weight:600;">${esc(user.name)}</div>
                  <div style="font-size:11.5px;color:var(--ink-secondary);">${esc(user.affiliation || user.userCode)}</div>
                </div>
              </div>
              <span class="tag-chip">${already ? 'Already a member' : 'Found'}</span>
            </div>
          `;
        }, 200);
      });

      const submitAdd = async () => {
        const code = input.value.trim();
        if (!code) return;
        const { data, error } = await sb.rpc('add_project_member_by_code', {
          p_project_id: state.activeProject.id,
          p_user_code: code,
        });
        if (error) {
          feedback.innerHTML = `<div class="error-banner">${esc(error.message)}</div>`;
          return;
        }
        await loadProjectDetails(state.activeProject.id);
        renderWorkspaceHeader();
        renderDiscussionPane();
        toast(`Added ${data?.name || code.toUpperCase()} to project`);
        renderBody();
      };

      document.getElementById('btn-add-member-submit')?.addEventListener('click', submitAdd);
      input?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submitAdd(); } });

      document.getElementById('btn-members-leave-project')?.addEventListener('click', () => {
        openLeaveProjectConfirmModal(state.activeProject, { fromWorkspace: true });
      });

      document.querySelectorAll('[data-remove-member]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const targetUuid = btn.getAttribute('data-remove-member');
          if (targetUuid === state.user.id) {
            openLeaveProjectConfirmModal(state.activeProject, { fromWorkspace: true });
            return;
          }
          const { error } = await sb
            .from('project_members')
            .delete()
            .match({ project_id: state.activeProject.id, user_id: targetUuid });
          if (error) return toast(error.message);
          await loadProjectDetails(state.activeProject.id);
          renderWorkspaceHeader();
          renderDiscussionPane();
          toast('Member removed');
          renderBody();
        });
      });
    };
    renderBody();
  }

  function openDeleteNoteConfirmModal(note, { scope = 'workspace' } = {}) {
    if (!note) return;
    const previewTitle = note.title || (note.content ? note.content.slice(0, 60) : 'Untitled private note');
    showModal(`
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="Delete private note">
        <div class="modal-header">
          <h3>Delete Private Note</h3>
          <button type="button" class="btn btn-icon" data-close-modal>${icons.close}</button>
        </div>
        <div class="modal-body">
          <p style="margin:0 0 12px;font-size:13.5px;color:var(--ink-secondary);">
            Permanently delete this private note and any private attachments inside it? This cannot be undone.
          </p>
          <div style="padding:10px 12px;border-radius:8px;background:var(--bg-canvas);font-size:13px;color:var(--ink-primary);font-weight:500;">
            ${esc(previewTitle)}
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
          <button type="button" id="btn-confirm-delete-note" class="btn btn-danger">Delete Note</button>
        </div>
      </div>
    `);

    document.getElementById('btn-confirm-delete-note')?.addEventListener('click', async () => {
      const btn = document.getElementById('btn-confirm-delete-note');
      if (btn) { btn.disabled = true; btn.textContent = 'Deleting…'; }
      const { error } = await sb.from('private_notes').delete().eq('id', note.id).eq('user_id', state.user.id);
      if (error) {
        if (btn) { btn.disabled = false; btn.textContent = 'Delete Note'; }
        return toast(error.message || 'Could not delete note');
      }
      const paths = collectPrivatePathsFromNote(note);
      if (paths.length) {
        sb.storage.from('project-attachments').remove(paths).catch(() => {});
      }
      closeModal();
      if (scope === 'all-notes') {
        if (state.editingAllNoteId === note.id) state.editingAllNoteId = null;
        state.allNotes = state.allNotes.filter((n) => n.id !== note.id);
        loadProjects().catch(() => {});
        render();
      } else {
        if (state.editingNoteId === note.id) {
          state.editingNoteId = null;
          state.editingNoteTags = [];
          state.editingNoteBundles = [];
          state.pendingEditNoteFiles = [];
          state.removedEditNoteAttIds = [];
        }
        state.notes = state.notes.filter((n) => n.id !== note.id);
        renderPrivatePane();
      }
      toast('Private note deleted');
    });
  }

  function openDeleteMessageConfirmModal(item, { isReply = false } = {}) {
    if (!item) return;
    const plain = getMessagePlainText(item.content).trim();
    const preview = plain
      ? plain.length > 140
        ? `${plain.slice(0, 140)}…`
        : plain
      : item.attachments?.length
        ? `[Attachment: ${item.attachments[0].filename}]`
        : '(message)';
    const replyCount = !isReply && item.thread ? item.thread.replyCount || 0 : 0;

    showModal(`
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="Delete ${isReply ? 'reply' : 'message'}">
        <div class="modal-header">
          <h3>Delete ${isReply ? 'Thread Reply' : 'Message'}</h3>
          <button type="button" class="btn btn-icon" data-close-modal>${icons.close}</button>
        </div>
        <div class="modal-body">
          <p style="margin:0 0 10px;font-size:13.5px;color:var(--ink-secondary);">
            Permanently delete this ${isReply ? 'reply' : 'message'}? If anyone saved it in their Private Notes, it will appear there as <em>“Message has been deleted”</em>.
            ${replyCount > 0 ? `<br/><strong style="color:var(--accent-danger);">Note:</strong> This will also delete its ${replyCount} thread ${replyCount === 1 ? 'reply' : 'replies'}.` : ''}
          </p>
          <div style="padding:10px 12px;border-radius:8px;background:var(--bg-canvas);font-size:13px;color:var(--ink-secondary);">
            ${esc(preview)}
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
          <button type="button" id="btn-confirm-delete-msg" class="btn btn-danger">Delete ${isReply ? 'Reply' : 'Message'}</button>
        </div>
      </div>
    `);

    document.getElementById('btn-confirm-delete-msg')?.addEventListener('click', async () => {
      const btn = document.getElementById('btn-confirm-delete-msg');
      if (btn) { btn.disabled = true; btn.textContent = 'Deleting…'; }
      const table = isReply ? 'thread_replies' : 'messages';
      const { data: deletedRows, error } = await sb
        .from(table)
        .delete()
        .eq('id', item.id)
        .eq('author_id', state.user.id)
        .select('id');
      if (error) {
        if (btn) { btn.disabled = false; btn.textContent = `Delete ${isReply ? 'Reply' : 'Message'}`; }
        return toast(error.message || 'Could not delete message');
      }
      if (!deletedRows || deletedRows.length === 0) {
        if (btn) { btn.disabled = false; btn.textContent = `Delete ${isReply ? 'Reply' : 'Message'}`; }
        return toast('Delete permission missing in Supabase — please run the Delete Messages SQL migration first.');
      }

      const deletedIds = new Set([item.id]);
      if (!isReply && item.replies?.length) {
        item.replies.forEach((r) => deletedIds.add(r.id));
      }

      const redactLocalBundles = (bundles) =>
        (bundles || []).map((b) => ({
          ...b,
          messages: (b.messages || []).map((m) =>
            deletedIds.has(m.id) ? { ...m, deleted: true, content: '', attachments: [] } : m
          ),
        }));
      state.pendingNoteBundles = redactLocalBundles(state.pendingNoteBundles);
      state.editingNoteBundles = redactLocalBundles(state.editingNoteBundles);
      state.selectedMessageIds = state.selectedMessageIds.filter((id) => !deletedIds.has(id));
      if (!isReply && state.activeThreadMessageId === item.id) {
        state.activeThreadMessageId = null;
        state.activeThreadReplies = [];
      }
      if (state.editingMessageId === item.id) state.editingMessageId = null;
      if (state.editingReplyId === item.id) state.editingReplyId = null;

      closeModal();
      await Promise.all([loadDiscussion(state.activeProject.id), loadPrivateNotes(state.activeProject.id)]);
      renderDiscussionPane();
      if (!state.editingNoteId) {
        const prevTitle = document.getElementById('quick-note-title-input')?.value || '';
        const prevBody = document.getElementById('quick-note-input')?.value || '';
        renderPrivatePane();
        const tEl = document.getElementById('quick-note-title-input');
        const bEl = document.getElementById('quick-note-input');
        if (tEl) tEl.value = prevTitle;
        if (bEl) bEl.value = prevBody;
      }
      toast(isReply ? 'Reply deleted' : 'Message deleted');
    });
  }

  function openStartThreadModal(msg, isRename = false) {
    const plain = getMessagePlainText(msg.content);
    const defaultTitle = msg.thread ? msg.thread.title : plain.slice(0, 56) || 'Attachment thread';
    showModal(`
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>${isRename ? 'Rename Thread' : 'Start a Discussion Thread'}</h3>
          <button type="button" class="btn btn-icon" data-close-modal>${icons.close}</button>
        </div>
        <form id="start-thread-form">
          <div class="modal-body">
            <div style="padding:10px 12px;border-radius:8px;background:var(--bg-canvas);font-size:13px;color:var(--ink-secondary);">
              <strong>${esc(msg.author.name)}:</strong> ${esc((plain || '(attachment)').slice(0, 140))}
            </div>
            <div class="field">
              <label for="thread-title-input">Thread Name</label>
              <input id="thread-title-input" class="input" value="${esc(defaultTitle)}" required />
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
            <button type="submit" class="btn btn-primary">${isRename ? 'Save Name' : 'Create & Open Thread'}</button>
          </div>
        </form>
      </div>
    `);
    const inp = document.getElementById('thread-title-input');
    inp?.focus();
    inp?.select();
    document.getElementById('start-thread-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = inp.value.trim();
      const { error } = await sb.from('messages').update({ thread_title: title }).eq('id', msg.id);
      if (error) return toast(error.message);
      await loadDiscussion(state.activeProject.id);
      closeModal();
      openThread(msg.id);
    });
  }

  function openAccountSettingsModal() {
    showModal(`
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>Account Settings</h3>
          <button type="button" class="btn btn-icon" data-close-modal>${icons.close}</button>
        </div>
        <form id="account-settings-form">
          <div class="modal-body">
            <div class="field">
              <label>Your Unique User ID</label>
              <div style="display:flex;align-items:center;gap:8px;">
                <span class="id-badge">${esc(state.user.userCode)}</span>
                <span class="field-hint">Share this ID so collaborators can add you to projects.</span>
              </div>
            </div>
            <div class="field">
              <label for="acc-name">Full Name</label>
              <input id="acc-name" class="input" value="${esc(state.user.name)}" required />
            </div>
            <div class="field">
              <label for="acc-aff">Affiliation / Field</label>
              <input id="acc-aff" class="input" value="${esc(state.user.affiliation)}" placeholder="e.g. Computational Linguistics Lab" />
            </div>
            <div class="field" style="padding-top:10px;border-top:1px solid var(--border-subtle);">
              <label for="acc-new-pw">Change Password (optional)</label>
              <input id="acc-new-pw" type="password" class="input" minlength="6" placeholder="Leave blank to keep current password" autocomplete="new-password" />
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
            <button type="submit" class="btn btn-primary">Save Changes</button>
          </div>
        </form>
      </div>
    `);
    document.getElementById('account-settings-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('acc-name').value.trim();
      const affiliation = document.getElementById('acc-aff').value.trim();
      const newPassword = document.getElementById('acc-new-pw').value;
      if (!name) return;

      const { error: profErr } = await sb
        .from('profiles')
        .update({ name, affiliation })
        .eq('id', state.user.id);
      if (profErr) return toast(profErr.message);

      if (newPassword) {
        const { error: pwErr } = await sb.auth.updateUser({ password: newPassword });
        if (pwErr) return toast(pwErr.message);
      }

      state.user = { ...state.user, name, affiliation };
      await loadProjects();
      closeModal();
      render();
      toast(newPassword ? 'Profile & password updated' : 'Profile updated');
    });
  }

  async function handleLogout() {
    unsubscribeRealtime();
    closeContextMenu();
    await sb.auth.signOut();
    state.user = null;
    state.activeProject = null;
    state.landingView = 'projects';
    state.projects = [];
    state.allNotes = [];
    state.allNoteTargetProjectId = GENERAL_NOTE_KEY;
    state.allNoteComposerTags = [];
    state.allNotePendingFiles = [];
    state.allNoteCaptureError = '';
    state.allNoteTagsByProject = {};
    state.selectedMessageIds = [];
    state.pendingNoteBundles = [];
    state.editingNoteBundles = [];
    state.noteCaptureError = '';
    state.authMode = 'login';
    state.authError = '';
    state.authNotice = '';
    render();
  }

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#msg-context-menu')) closeContextMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (document.getElementById('msg-context-menu')) {
        closeContextMenu();
        return;
      }
      if (state.activeProject && state.selectedMessageIds.length) {
        state.selectedMessageIds = [];
        renderDiscussionPane();
      }
    }
  });

  window.addEventListener('dragover', (e) => {
    if (isFileDrag(e)) e.preventDefault();
  });
  window.addEventListener('drop', (e) => {
    document.querySelectorAll('.file-drop-active').forEach((n) => n.classList.remove('file-drop-active'));
    if (isFileDrag(e)) e.preventDefault();
  });
  window.addEventListener('dragend', () => {
    document.querySelectorAll('.file-drop-active').forEach((n) => n.classList.remove('file-drop-active'));
  });

  init();
})();
