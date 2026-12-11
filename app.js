(() => {
  const QUICK_TAGS = ['idea', 'citation', 'method', 'question', 'todo'];
  const QUICK_REACTIONS = ['👍', '💡', '📌', '❓'];
  const PROJECT_TAGS = ['Paper Draft', 'Literature Review', 'Experiment', 'Grant Proposal', 'Seminar', 'Research'];
  const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf']);
  const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
  const LOCAL_CFG_KEY = 'quokka_supabase_local_cfg_v1';

  let sb = null;
  const signedUrlCache = new Map(); // storage_path -> { url, expiresAt }

  const state = {
    configured: false,
    user: null, // { id (uuid), userCode (AC-XXXX), name, affiliation, avatarColor }
    authMode: 'login',
    authError: '',
    authNotice: '',
    loading: true,
    projects: [],
    projectFilter: 'all',
    projectSearch: '',
    activeProject: null,
    notes: [],
    noteFilterTag: 'all',
    notePinnedOnly: false,
    noteSearch: '',
    composerTags: [],
    editingNoteId: null,
    messages: [],
    activeThreadMessageId: null,
    activeThreadReplies: [],
    showAllThreadsIndex: false,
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
    // Retry briefly in case the on_auth_user_created trigger just ran
    for (let i = 0; i < 4; i += 1) {
      const { data } = await sb.from('profiles').select('*').eq('id', userId).maybeSingle();
      if (data) return mapProfile(data);
      await new Promise((r) => setTimeout(r, 250));
    }
    return null;
  }

  async function loadProjects() {
    const { data: projectsRaw, error } = await sb
      .from('projects')
      .select(`
        id, title, description, tag, owner_id, created_at, updated_at,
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

  async function loadPrivateNotes(projectId) {
    const { data, error } = await sb
      .from('private_notes')
      .select('*')
      .eq('project_id', projectId)
      .eq('user_id', state.user.id)
      .order('pinned', { ascending: false })
      .order('updated_at', { ascending: false });
    if (error) throw error;
    state.notes = (data || []).map((n) => ({
      id: n.id,
      projectId: n.project_id,
      userId: n.user_id,
      title: n.title || '',
      content: n.content || '',
      tags: n.tags || [],
      pinned: Boolean(n.pinned),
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

    const allAtts = await hydrateAttachments(attsRes.data || []);
    const attsByMsg = new Map();
    const attsByReply = new Map();
    for (const a of allAtts) {
      if (a.storagePath) {
        const raw = (attsRes.data || []).find((x) => x.id === a.id);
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
    const scheduleRefresh = () => {
      clearTimeout(state.refreshTimer);
      state.refreshTimer = setTimeout(async () => {
        if (!state.activeProject || state.activeProject.id !== projectId) return;
        try {
          await Promise.all([loadProjectDetails(projectId), loadDiscussion(projectId)]);
          renderWorkspaceHeader();
          renderDiscussionPane();
        } catch {}
      }, 220);
    };

    const filter = `project_id=eq.${projectId}`;
    state.realtimeChannel = sb
      .channel(`project:${projectId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'thread_replies', filter }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions', filter }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attachments', filter }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_members', filter }, scheduleRefresh)
      .subscribe();
  }

  async function openProject(projectId) {
    try {
      await Promise.all([loadProjectDetails(projectId), loadPrivateNotes(projectId), loadDiscussion(projectId)]);
      state.activeThreadMessageId = null;
      state.activeThreadReplies = [];
      state.showAllThreadsIndex = false;
      state.pendingChatFiles = [];
      state.pendingThreadFiles = [];
      state.editingNoteId = null;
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

  async function closeProject() {
    unsubscribeRealtime();
    state.activeProject = null;
    state.activeThreadMessageId = null;
    state.showAllThreadsIndex = false;
    await loadProjects();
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
    const { data: { session } } = await sb.auth.getSession();
    if (session?.user) {
      state.user = await loadMyProfile(session.user.id);
      if (state.user) await loadProjects();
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
      app.innerHTML = renderLibraryView();
      bindLibraryEvents();
      return;
    }
    app.innerHTML = renderWorkspaceView();
    bindWorkspaceEvents();
  }

  // =========================================================================
  // SETUP VIEW (when config.js hasn't been filled in yet)
  // =========================================================================
  function renderSetupView() {
    return `
      <div class="auth-shell">
        <section class="auth-editorial">
          <div class="brand-mark">
            <span class="brand-icon">${icons.book}</span>
            <span>Quokka</span>
          </div>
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
        <section class="auth-editorial">
          <div class="brand-mark">
            <span class="brand-icon">${icons.book}</span>
            <span>Quokka</span>
          </div>
          <div class="auth-hero">
            <h1>Where private research notes meet focused lab discussions.</h1>
            <p>
              Organize academic work by project — never by scattered chat rooms.
              Jot titled private notes on the left (随手记), and collaborate with
              Discord-style threads, pictures, and PDFs on the right.
            </p>
            <div class="pillars">
              <div class="pillar">
                <span class="pillar-num">01</span>
                <div><h3>Unique Researcher ID</h3><p>Every account receives a clean ID (e.g. <code>AC-4821</code>) so colleagues can add you to any project in seconds.</p></div>
              </div>
              <div class="pillar">
                <span class="pillar-num">02</span>
                <div><h3>Database-Enforced Private Notes</h3><p>Your 随手记 scratchpad inside each project is locked to your account at the database level.</p></div>
              </div>
              <div class="pillar">
                <span class="pillar-num">03</span>
                <div><h3>Live Threads, Images &amp; PDFs</h3><p>Real-time project discussions with Discord-style threads and 10 MB image/PDF attachments.</p></div>
              </div>
            </div>
          </div>
          <div style="font-size:12px;color:var(--ink-muted);">Invite-only academic workspace · Powered by GitHub Pages + Supabase</div>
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
                <input id="login-email" type="email" class="input" placeholder="you@university.edu" required autocomplete="email" />
              </div>
              <div class="field">
                <label for="login-password">Password</label>
                <input id="login-password" type="password" class="input" placeholder="Enter your password" required autocomplete="current-password" />
              </div>
              <button type="submit" class="btn btn-primary" style="width:100%;padding:10px;">Sign In to Workspace</button>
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
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        state.authError = error.message;
        render();
        return;
      }
      state.user = await loadMyProfile(data.user.id);
      if (state.user) {
        await loadProjects();
        toast(`Welcome back, ${state.user.name}`);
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
      if (state.projectFilter === 'owned' && p.ownerId !== state.user.id) return false;
      if (state.projectFilter === 'shared' && p.ownerId === state.user.id) return false;
      if (q) {
        const hay = `${p.title} ${p.description} ${p.tag} ${p.members.map((m) => `${m.name} ${m.userCode}`).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderLibraryView() {
    const list = getFilteredProjects();
    return `
      <header class="topbar">
        <div class="topbar-left">
          <div class="brand-mark">
            <span class="brand-icon">${icons.book}</span>
            <span>Quokka</span>
          </div>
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

      <main class="library-container">
        <div class="library-header">
          <div>
            <h1>Research Projects</h1>
            <p class="library-subtitle">
              Each project pairs your private quick notes (随手记) with a shared threaded discussion.
            </p>
          </div>
          <button type="button" id="btn-new-project" class="btn btn-primary">
            ${icons.plus} <span>New Project</span>
          </button>
        </div>

        <div class="library-controls">
          <div class="filter-tabs" role="tablist">
            <button type="button" class="filter-tab ${state.projectFilter === 'all' ? 'active' : ''}" data-pfilter="all">All Projects (${state.projects.length})</button>
            <button type="button" class="filter-tab ${state.projectFilter === 'owned' ? 'active' : ''}" data-pfilter="owned">Owned by Me</button>
            <button type="button" class="filter-tab ${state.projectFilter === 'shared' ? 'active' : ''}" data-pfilter="shared">Shared with Me</button>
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
            <h3>No projects here yet</h3>
            <p style="margin:0 0 18px;">Start a new research project, or share your User ID (<strong class="mono">${esc(state.user.userCode)}</strong>) with a collaborator.</p>
            <button type="button" id="btn-empty-new-project" class="btn btn-primary">${icons.plus} Create Your First Project</button>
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
    return `
      <article class="project-card" data-open-project="${esc(p.id)}" tabindex="0" role="button">
        <div class="project-card-top">
          <span class="tag-chip ${isShared ? 'shared' : ''}">${esc(p.tag)}</span>
          <span class="mono" style="font-size:11px;color:var(--ink-muted);">${esc(timeAgo(p.updatedAt))}</span>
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

  function bindLibraryEvents() {
    document.getElementById('btn-copy-my-id')?.addEventListener('click', () => copyText(state.user.userCode, 'Copied User ID'));
    document.getElementById('btn-account-settings')?.addEventListener('click', openAccountSettingsModal);
    document.getElementById('btn-logout')?.addEventListener('click', handleLogout);
    document.getElementById('btn-new-project')?.addEventListener('click', openNewProjectModal);
    document.getElementById('btn-empty-new-project')?.addEventListener('click', openNewProjectModal);

    document.querySelectorAll('[data-pfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.projectFilter = btn.getAttribute('data-pfilter');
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

    document.querySelectorAll('[data-open-project]').forEach((card) => {
      const open = () => openProject(card.getAttribute('data-open-project'));
      card.addEventListener('click', open);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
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
          ${showNotes ? `<section id="pane-private" class="pane pane-private" style="width:${notesWidth};">${renderPrivatePaneInner()}</section>` : ''}
          ${state.layoutMode === 'split' ? `<div id="pane-splitter" class="splitter" title="Drag to resize panes"></div>` : ''}
          ${showDiscussion ? `<section id="pane-discussion" class="pane pane-discussion" style="width:${discWidth};">${renderDiscussionPaneInner()}</section>` : ''}
        </div>
      </div>
    `;
  }

  function renderWorkspaceHeaderInner() {
    const p = state.activeProject;
    return `
      <div class="topbar-left">
        <button type="button" id="btn-back-projects" class="btn btn-ghost btn-sm">${icons.back} <span>Projects</span></button>
        <div class="workspace-title-group">
          <h1 id="workspace-project-title" class="workspace-project-title" title="Click to edit project details">${esc(p.title)}</h1>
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
      if (state.noteFilterTag !== 'all' && !(n.tags || []).includes(state.noteFilterTag)) return false;
      if (
        q &&
        !(n.title || '').toLowerCase().includes(q) &&
        !(n.content || '').toLowerCase().includes(q) &&
        !(n.tags || []).some((t) => t.includes(q))
      ) {
        return false;
      }
      return true;
    });
  }

  function renderPrivatePaneInner() {
    const filtered = getFilteredNotes();
    const usedTags = Array.from(new Set(state.notes.flatMap((n) => n.tags || [])));
    return `
      <div class="pane-header">
        <div class="pane-header-title">
          <h2>Private Quick Notes <span style="font-weight:400;color:var(--ink-muted);">· 随手记</span></h2>
          <span class="privacy-pill">${icons.lock} Only visible to you</span>
        </div>
        <span class="mono" style="font-size:11.5px;color:var(--ink-muted);">${state.notes.length} notes</span>
      </div>

      <div class="quick-capture">
        <div class="quick-capture-box">
          <input id="quick-note-title-input" class="quick-note-title-input" placeholder="Note title (optional)…" />
          <textarea id="quick-note-input" placeholder="Capture a fleeting academic thought, paper citation, hypothesis, or todo… (⌘/Ctrl + Enter to save)"></textarea>
          <div class="quick-capture-footer">
            <div class="tag-selector">
              ${QUICK_TAGS.map((t) => `<button type="button" class="tag-toggle ${state.composerTags.includes(t) ? 'active' : ''}" data-composer-tag="${t}">#${t}</button>`).join('')}
            </div>
            <button type="button" id="btn-capture-note" class="btn btn-primary btn-sm">${icons.plus} Capture Note</button>
          </div>
        </div>
      </div>

      <div class="notes-toolbar">
        <div class="notes-filter-chips">
          <button type="button" class="tag-toggle ${state.noteFilterTag === 'all' && !state.notePinnedOnly ? 'active' : ''}" data-note-filter="all">All</button>
          <button type="button" class="tag-toggle ${state.notePinnedOnly ? 'active' : ''}" id="btn-filter-pinned">Pinned</button>
          ${usedTags.map((t) => `<button type="button" class="tag-toggle ${state.noteFilterTag === t ? 'active' : ''}" data-note-filter="${esc(t)}">#${esc(t)}</button>`).join('')}
        </div>
        <input id="notes-search-input" class="input notes-search" placeholder="Filter notes..." value="${esc(state.noteSearch)}" />
      </div>

      <div id="notes-list" class="notes-list">
        ${
          filtered.length === 0
            ? `<div style="text-align:center;padding:40px 16px;color:var(--ink-muted);font-size:13px;">
                ${state.notes.length === 0 ? 'Your private scratchpad for this project is empty.<br/>Jot rough thoughts above — nobody else in the project can see them.' : 'No notes match your current filter.'}
               </div>`
            : filtered.map(renderNoteCard).join('')
        }
      </div>
    `;
  }

  function renderNoteCard(n) {
    const isEditing = state.editingNoteId === n.id;
    return `
      <article class="note-card ${n.pinned ? 'pinned' : ''}" data-note-id="${esc(n.id)}">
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
            <textarea id="edit-note-textarea-${esc(n.id)}" class="textarea">${esc(n.content)}</textarea>
            <div style="display:flex;gap:8px;justify-content:flex-end;">
              <button type="button" class="btn btn-secondary btn-sm" data-cancel-edit>Cancel</button>
              <button type="button" class="btn btn-primary btn-sm" data-save-edit="${esc(n.id)}">Save Changes</button>
            </div>
          </div>
        `
            : `
          ${n.title ? `<h3 class="note-title">${esc(n.title)}</h3>` : ''}
          ${n.content ? `<div class="note-content">${esc(n.content)}</div>` : ''}
        `
        }
        ${n.tags && n.tags.length ? `<div class="note-card-tags">${n.tags.map((t) => `<span class="note-tag">#${esc(t)}</span>`).join('')}</div>` : ''}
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

  function renderDiscussionHeaderInner() {
    const p = state.activeProject;
    const threadCount = state.messages.filter((m) => m.thread).length;
    return `
      <div class="pane-header-title">
        <h2>Project Discussion</h2>
        <span class="public-pill">${icons.users} Shared · ${p.members.length} ${p.members.length === 1 ? 'member' : 'members'}</span>
      </div>
      <button type="button" id="btn-all-threads" class="btn btn-secondary btn-sm">
        ${icons.branch} <span>Threads (${threadCount})</span>
      </button>
    `;
  }

  function renderDiscussionPaneInner() {
    const activeParent = state.activeThreadMessageId
      ? state.messages.find((m) => m.id === state.activeThreadMessageId)
      : null;

    return `
      <div id="discussion-pane-header" class="pane-header">${renderDiscussionHeaderInner()}</div>
      <div id="messages-list" class="messages-list">
        ${
          state.messages.length === 0
            ? `<div style="text-align:center;padding:48px 18px;color:var(--ink-muted);font-size:13.5px;">
                No discussion messages yet.<br/>Start a conversation or attach images &amp; PDFs — any message can branch into a Discord-style thread.
               </div>`
            : state.messages.map(renderMessageRow).join('')
        }
      </div>

      <div class="chat-composer">
        ${renderPendingFilesHtml(state.pendingChatFiles, 'chat')}
        <div class="composer-box">
          <input id="chat-file-input" type="file" accept="image/png,image/jpeg,image/gif,image/webp,application/pdf" multiple hidden />
          <button type="button" id="btn-attach-chat" class="btn btn-icon" title="Attach image or PDF (up to 10 MB)">${icons.paperclip}</button>
          <textarea id="chat-message-input" rows="1" placeholder="Post to project discussion or paste an image… (Enter to send)"></textarea>
          <button type="button" id="btn-send-message" class="btn btn-primary btn-sm" ${state.uploading ? 'disabled' : ''}>
            ${icons.send} ${state.uploading ? 'Sending…' : 'Send'}
          </button>
        </div>
      </div>

      ${activeParent ? renderThreadDrawer(activeParent) : ''}
      ${!activeParent && state.showAllThreadsIndex ? renderAllThreadsDrawer() : ''}
    `;
  }

  function renderMessageRow(m) {
    return `
      <div class="message-row" data-message-id="${esc(m.id)}">
        ${avatarHtml(m.author, 34)}
        <div class="message-body">
          <div class="message-meta">
            <span class="message-author">${esc(m.author.name)}</span>
            <span class="message-author-id">${esc(m.author.userCode)}</span>
            <span class="message-time">${esc(timeAgo(m.createdAt))}</span>
          </div>
          ${m.content ? `<div class="message-text">${esc(m.content)}</div>` : ''}
          ${renderAttachmentsHtml(m.attachments)}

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

        <div class="message-hover-bar">
          ${QUICK_REACTIONS.map((em) => `<button type="button" class="hover-action-btn" data-react-msg="${esc(m.id)}" data-react-emoji="${em}">${em}</button>`).join('')}
          <button type="button" class="hover-action-btn" data-start-thread="${esc(m.id)}">
            ${icons.branch} <span>${m.thread ? 'Open Thread' : 'Thread'}</span>
          </button>
          <button type="button" class="hover-action-btn" data-save-to-notes="${esc(m.id)}">
            ${icons.saveLeft} <span>Save Note</span>
          </button>
        </div>
      </div>
    `;
  }

  function renderThreadDrawer(parent) {
    const title = parent.thread ? parent.thread.title : parent.content.slice(0, 56) || 'Attachment thread';
    return `
      <aside class="thread-drawer" aria-label="Discussion thread">
        <div class="thread-drawer-header">
          <div class="thread-drawer-title-wrap">
            <button type="button" id="btn-close-thread" class="btn btn-icon">${icons.back}</button>
            <span style="color:var(--accent-thread);display:flex;">${icons.branch}</span>
            <h3 class="thread-drawer-title" title="${esc(title)}">${esc(title)}</h3>
          </div>
          <button type="button" id="btn-rename-thread" class="btn btn-ghost btn-sm">${icons.edit} Rename</button>
        </div>

        <div class="thread-starter-box">
          <div class="thread-starter-label">Thread Starter</div>
          <div style="display:flex;gap:10px;align-items:flex-start;">
            ${avatarHtml(parent.author, 28)}
            <div style="min-width:0;flex:1;">
              <div class="message-meta">
                <span class="message-author">${esc(parent.author.name)}</span>
                <span class="message-author-id">${esc(parent.author.userCode)}</span>
                <span class="message-time">${esc(timeAgo(parent.createdAt))}</span>
              </div>
              ${parent.content ? `<div class="message-text" style="font-size:13.5px;">${esc(parent.content)}</div>` : ''}
              ${renderAttachmentsHtml(parent.attachments)}
            </div>
          </div>
        </div>

        <div id="thread-replies-list" class="messages-list">
          ${
            state.activeThreadReplies.length === 0
              ? `<div style="text-align:center;padding:32px 16px;color:var(--ink-muted);font-size:13px;">No replies yet. Add a follow-up or attach an image/PDF below.</div>`
              : state.activeThreadReplies
                  .map(
                    (r) => `
                <div class="message-row">
                  ${avatarHtml(r.author, 30)}
                  <div class="message-body">
                    <div class="message-meta">
                      <span class="message-author">${esc(r.author.name)}</span>
                      <span class="message-author-id">${esc(r.author.userCode)}</span>
                      <span class="message-time">${esc(timeAgo(r.createdAt))}</span>
                    </div>
                    ${r.content ? `<div class="message-text">${esc(r.content)}</div>` : ''}
                    ${renderAttachmentsHtml(r.attachments)}
                  </div>
                </div>
              `
                  )
                  .join('')
          }
        </div>

        <div class="chat-composer">
          ${renderPendingFilesHtml(state.pendingThreadFiles, 'thread')}
          <div class="composer-box">
            <input id="thread-file-input" type="file" accept="image/png,image/jpeg,image/gif,image/webp,application/pdf" multiple hidden />
            <button type="button" id="btn-attach-thread" class="btn btn-icon" title="Attach image or PDF (up to 10 MB)">${icons.paperclip}</button>
            <textarea id="thread-reply-input" rows="1" placeholder="Reply in thread or paste an image… (Enter to send)"></textarea>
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
              ? `<div style="text-align:center;padding:42px 16px;color:var(--ink-muted);font-size:13px;">No threads yet. Hover any message and click <strong>Thread</strong>.</div>`
              : threaded
                  .map(
                    (m) => `
                <button type="button" class="thread-index-item" data-open-thread="${esc(m.id)}">
                  <div style="font-weight:600;color:var(--accent-thread);margin-bottom:4px;">${esc(m.thread.title)}</div>
                  <div style="font-size:12.5px;color:var(--ink-secondary);margin-bottom:8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                    ${esc(m.author.name)}: ${esc(m.content || '(attachment)')}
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

  function bindPrivatePaneEvents() {
    const titleInput = document.getElementById('quick-note-title-input');
    const noteInput = document.getElementById('quick-note-input');
    const capture = async () => {
      const title = titleInput?.value.trim() || '';
      const content = noteInput?.value.trim() || '';
      if (!content && !title) return;
      const { error } = await sb.from('private_notes').insert({
        project_id: state.activeProject.id,
        user_id: state.user.id,
        title,
        content,
        tags: state.composerTags,
        pinned: false,
      });
      if (error) return toast(error.message);
      state.composerTags = [];
      await loadPrivateNotes(state.activeProject.id);
      renderPrivatePane();
      document.getElementById('quick-note-title-input')?.focus();
    };

    document.getElementById('btn-capture-note')?.addEventListener('click', capture);
    titleInput?.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); capture(); }
      else if (e.key === 'Enter') { e.preventDefault(); noteInput?.focus(); }
    });
    noteInput?.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); capture(); }
    });

    document.querySelectorAll('[data-composer-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tag = btn.getAttribute('data-composer-tag');
        state.composerTags = state.composerTags.includes(tag)
          ? state.composerTags.filter((t) => t !== tag)
          : [...state.composerTags, tag];
        btn.classList.toggle('active');
      });
    });

    document.querySelectorAll('[data-note-filter]').forEach((btn) => {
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

    document.querySelectorAll('[data-pin-note]').forEach((btn) => {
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

    document.querySelectorAll('[data-edit-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.editingNoteId = btn.getAttribute('data-edit-note');
        renderPrivatePane();
        document.getElementById(`edit-note-title-${state.editingNoteId}`)?.focus();
      });
    });

    document.querySelectorAll('[data-cancel-edit]').forEach((btn) => {
      btn.addEventListener('click', () => { state.editingNoteId = null; renderPrivatePane(); });
    });

    document.querySelectorAll('[data-save-edit]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-save-edit');
        const title = document.getElementById(`edit-note-title-${id}`)?.value.trim() || '';
        const content = document.getElementById(`edit-note-textarea-${id}`)?.value.trim() || '';
        if (!content && !title) return;
        const { error } = await sb.from('private_notes').update({ title, content, updated_at: new Date().toISOString() }).eq('id', id);
        if (error) return toast(error.message);
        state.editingNoteId = null;
        await loadPrivateNotes(state.activeProject.id);
        renderPrivatePane();
        toast('Private note updated');
      });
    });

    document.querySelectorAll('[data-delete-note]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-delete-note');
        const { error } = await sb.from('private_notes').delete().eq('id', id);
        if (error) return toast(error.message);
        state.notes = state.notes.filter((n) => n.id !== id);
        renderPrivatePane();
        toast('Note deleted');
      });
    });

    document.querySelectorAll('[data-promote-note]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const note = state.notes.find((n) => n.id === btn.getAttribute('data-promote-note'));
        if (!note) return;
        const text = note.title ? (note.content ? `${note.title}\n${note.content}` : note.title) : note.content;
        const { error } = await sb.from('messages').insert({
          project_id: state.activeProject.id,
          author_id: state.user.id,
          content: text,
        });
        if (error) return toast(error.message);
        await loadDiscussion(state.activeProject.id);
        renderDiscussionPane();
        scrollMessagesToBottom();
        toast('Shared a copy to Project Discussion');
      });
    });
  }

  // ---- File Queue & Supabase Storage Upload ----
  function queueFiles(fileList, scope) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const target = scope === 'thread' ? state.pendingThreadFiles : state.pendingChatFiles;
    for (const file of files) {
      if (target.length >= 6) { toast('Up to 6 attachments per message.'); break; }
      if (!ALLOWED_MIMES.has(file.type)) {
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
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : '',
      });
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

  async function uploadQueuedAttachments(queued, { messageId = null, replyId = null }) {
    for (const item of queued) {
      const f = item.file;
      const safeName = (f.name || (f.type === 'application/pdf' ? 'document.pdf' : 'image.png'))
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 100);
      const storagePath = `${state.activeProject.id}/${crypto.randomUUID()}_${safeName}`;
      const { error: upErr } = await sb.storage
        .from('project-attachments')
        .upload(storagePath, f, { contentType: f.type, upsert: false });
      if (upErr) throw upErr;

      const { error: dbErr } = await sb.from('attachments').insert({
        project_id: state.activeProject.id,
        message_id: messageId,
        reply_id: replyId,
        uploader_id: state.user.id,
        filename: f.name || safeName,
        mime_type: f.type,
        size_bytes: f.size,
        storage_path: storagePath,
      });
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
    document.getElementById('btn-all-threads')?.addEventListener('click', () => {
      state.showAllThreadsIndex = true;
      state.activeThreadMessageId = null;
      renderDiscussionPane();
    });
    document.getElementById('btn-close-threads-index')?.addEventListener('click', () => {
      state.showAllThreadsIndex = false;
      renderDiscussionPane();
    });

    const chatFileInput = document.getElementById('chat-file-input');
    document.getElementById('btn-attach-chat')?.addEventListener('click', () => chatFileInput?.click());
    chatFileInput?.addEventListener('change', (e) => queueFiles(e.target.files, 'chat'));

    const threadFileInput = document.getElementById('thread-file-input');
    document.getElementById('btn-attach-thread')?.addEventListener('click', () => threadFileInput?.click());
    threadFileInput?.addEventListener('change', (e) => queueFiles(e.target.files, 'thread'));

    document.querySelectorAll('[data-remove-pending]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-remove-pending');
        const scope = btn.getAttribute('data-pending-scope');
        if (scope === 'thread') state.pendingThreadFiles = state.pendingThreadFiles.filter((a) => a.tempId !== id);
        else state.pendingChatFiles = state.pendingChatFiles.filter((a) => a.tempId !== id);
        renderDiscussionPane();
      });
    });

    document.querySelectorAll('[data-preview-att]').forEach((el) => {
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
        renderDiscussionPane();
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
      btn.addEventListener('click', async () => {
        const msg = state.messages.find((m) => m.id === btn.getAttribute('data-save-to-notes'));
        if (!msg) return;
        const attSummary = (msg.attachments || []).map((a) => `[Attachment: ${a.filename}]`).join('\n');
        const content = [msg.content, attSummary].filter(Boolean).join('\n');
        const { error } = await sb.from('private_notes').insert({
          project_id: state.activeProject.id,
          user_id: state.user.id,
          title: `Note from ${msg.author.name} (${msg.author.userCode})`,
          content,
          tags: ['idea'],
        });
        if (error) return toast(error.message);
        await loadPrivateNotes(state.activeProject.id);
        renderPrivatePane();
        toast('Saved to your Private Quick Notes');
      });
    });

    document.getElementById('btn-close-thread')?.addEventListener('click', () => {
      state.activeThreadMessageId = null;
      state.activeThreadReplies = [];
      state.pendingThreadFiles = [];
      renderDiscussionPane();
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

  function openNewProjectModal() {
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
              <select id="np-tag" class="select">${PROJECT_TAGS.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select>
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
    document.getElementById('np-title')?.focus();
    document.getElementById('new-project-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = document.getElementById('np-title').value.trim();
      const tag = document.getElementById('np-tag').value;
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
    showModal(`
      <div class="modal-card" role="dialog" aria-modal="true">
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
              <select id="ep-tag" class="select">${PROJECT_TAGS.map((t) => `<option value="${esc(t)}" ${t === p.tag ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
            </div>
            <div class="field">
              <label for="ep-desc">Abstract / Description</label>
              <textarea id="ep-desc" class="textarea">${esc(p.description)}</textarea>
            </div>
          </div>
          <div class="modal-footer" style="justify-content:space-between;">
            ${isOwner ? `<button type="button" id="btn-delete-project" class="btn btn-danger btn-sm">Delete Project</button>` : '<span></span>'}
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
              <button type="submit" class="btn btn-primary">Save</button>
            </div>
          </div>
        </form>
      </div>
    `);
    document.getElementById('edit-project-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = document.getElementById('ep-title').value.trim();
      const tag = document.getElementById('ep-tag').value;
      const description = document.getElementById('ep-desc').value.trim();
      const { error } = await sb
        .from('projects')
        .update({ title, tag, description, updated_at: new Date().toISOString() })
        .eq('id', p.id);
      if (error) return toast(error.message);
      await loadProjectDetails(p.id);
      closeModal();
      renderWorkspaceHeader();
      toast('Project updated');
    });
    document.getElementById('btn-delete-project')?.addEventListener('click', async () => {
      const { error } = await sb.from('projects').delete().eq('id', p.id);
      if (error) return toast(error.message);
      closeModal();
      toast('Project deleted');
      await closeProject();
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
          <div class="modal-footer">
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

      document.querySelectorAll('[data-remove-member]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const targetUuid = btn.getAttribute('data-remove-member');
          const { error } = await sb
            .from('project_members')
            .delete()
            .match({ project_id: state.activeProject.id, user_id: targetUuid });
          if (error) return toast(error.message);
          if (targetUuid === state.user.id) {
            closeModal();
            toast('Left project');
            await closeProject();
            return;
          }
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

  function openStartThreadModal(msg, isRename = false) {
    const defaultTitle = msg.thread ? msg.thread.title : msg.content.slice(0, 56) || 'Attachment thread';
    showModal(`
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>${isRename ? 'Rename Thread' : 'Start a Discussion Thread'}</h3>
          <button type="button" class="btn btn-icon" data-close-modal>${icons.close}</button>
        </div>
        <form id="start-thread-form">
          <div class="modal-body">
            <div style="padding:10px 12px;border-radius:8px;background:var(--bg-canvas);font-size:13px;color:var(--ink-secondary);">
              <strong>${esc(msg.author.name)}:</strong> ${esc((msg.content || '(attachment)').slice(0, 140))}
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
    await sb.auth.signOut();
    state.user = null;
    state.activeProject = null;
    state.projects = [];
    state.authMode = 'login';
    state.authError = '';
    state.authNotice = '';
    render();
  }

  init();
})();
