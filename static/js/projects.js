/**
 * projects.js — Claude-style Projects sidebar + panel for Fahmikun.
 *
 * Public API (called from main.js / index.html):
 *   Projects.load()           — initial load, renders sidebar section
 *   Projects.onSessionsLoaded(sessions) — called after sessions load, to group them by project
 *   Projects.getActiveProjectId()       — returns the currently selected project filter
 */

const Projects = (() => {
  // ─── State ────────────────────────────────────────────────────────────────
  let _projects = [];
  let _expandedIds = new Set(JSON.parse(localStorage.getItem('_proj_expanded') || '[]'));
  let _panelProjectId = null;
  let _panelTab = 'instructions';
  let _panelFiles = [];
  let _currentSessionProjectId = null;

  const _save_expanded = () =>
    localStorage.setItem('_proj_expanded', JSON.stringify([..._expandedIds]));

  // ─── API helpers ──────────────────────────────────────────────────────────
  const _api = (method, path, body) => {
    const opts = { method, headers: {} };
    if (body instanceof FormData) {
      opts.body = body;
    } else if (body) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    return fetch(path, opts).then(r => {
      if (!r.ok) return r.json().then(e => { throw new Error(e.detail || e.error || r.statusText); });
      return r.json();
    });
  };

  // ─── Colour helpers ───────────────────────────────────────────────────────
  const PALETTE = ['#7c6af7','#e06c75','#e5c07b','#56b6c2','#98c379','#c678dd','#61afef','#be5046'];
  const _autoColor = (id) => PALETTE[id.charCodeAt(0) % PALETTE.length];

  // ─── Render sidebar section ───────────────────────────────────────────────
  function _renderSidebar(sessions = []) {
    const container = document.getElementById('projects-sidebar-section');
    if (!container) return;

    // Group sessions by project
    const grouped = {};
    for (const s of sessions) {
      if (s.project_id) {
        (grouped[s.project_id] = grouped[s.project_id] || []).push(s);
      }
    }

    const active = (window.sessionModule && window.sessionModule.getCurrentSessionId)
      ? window.sessionModule.getCurrentSessionId()
      : null;

    let html = `
      <div class="proj-section-header">
        <span class="proj-section-label">PROJECTS</span>
        <button class="proj-new-btn" id="proj-new-btn" title="New Project">+</button>
      </div>
      <div class="proj-list" id="proj-list">
    `;

    if (_projects.length === 0) {
      html += `<div class="proj-empty">No projects yet</div>`;
    }

    for (const p of _projects) {
      const expanded = _expandedIds.has(p.id);
      const color = p.color || _autoColor(p.id);
      const projSessions = grouped[p.id] || [];
      const hasActiveSess = projSessions.some(s => s.id === active);
      html += `
        <div class="proj-item ${hasActiveSess ? 'proj-item--active' : ''}" data-pid="${p.id}">
          <div class="proj-item-row">
            <button class="proj-expand-btn" data-pid="${p.id}" title="${expanded ? 'Collapse' : 'Expand'}">
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <path d="${expanded ? 'M2 4l3 3 3-3' : 'M4 2l3 3-3 3'}" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </button>
            <span class="proj-emoji" style="color:${color}">${p.emoji || '📁'}</span>
            <span class="proj-name" data-pid="${p.id}" title="${p.name}">${p.name}</span>
            <button class="proj-settings-btn" data-pid="${p.id}" title="Project settings">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/>
              </svg>
            </button>
            <button class="proj-chat-btn" data-pid="${p.id}" title="New chat in project">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>
                <line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/>
              </svg>
            </button>
          </div>
          ${expanded ? `
          <div class="proj-sessions">
            ${projSessions.length === 0
              ? `<div class="proj-session-empty">No chats yet</div>`
              : projSessions.map(s => `
                <div class="proj-session-item ${s.id === active ? 'proj-session-item--active' : ''}"
                     data-sid="${s.id}" data-pid="${p.id}">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>
                  </svg>
                  <span>${s.name || 'Untitled Chat'}</span>
                </div>`).join('')}
          </div>` : ''}
        </div>
      `;
    }

    html += `</div>`;
    container.innerHTML = html;

    // Event listeners
    document.getElementById('proj-new-btn')?.addEventListener('click', _openCreateDialog);

    container.querySelectorAll('.proj-expand-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const pid = btn.dataset.pid;
        if (_expandedIds.has(pid)) _expandedIds.delete(pid);
        else _expandedIds.add(pid);
        _save_expanded();
        _renderSidebar(sessions);
      });
    });

    container.querySelectorAll('.proj-name').forEach(el => {
      el.addEventListener('click', e => {
        e.stopPropagation();
        const pid = el.dataset.pid;
        if (_expandedIds.has(pid)) _expandedIds.delete(pid);
        else _expandedIds.add(pid);
        _save_expanded();
        _renderSidebar(sessions);
      });
    });

    container.querySelectorAll('.proj-settings-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        openProjectPanel(btn.dataset.pid);
      });
    });

    container.querySelectorAll('.proj-chat-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        _newChatInProject(btn.dataset.pid);
      });
    });

    container.querySelectorAll('.proj-session-item').forEach(item => {
      item.addEventListener('click', () => {
        const sid = item.dataset.sid;
        if (window.sessionModule && window.sessionModule.selectSession) {
          window.sessionModule.selectSession(sid);
        } else if (typeof selectSession === 'function') {
          selectSession(sid);
        }
      });
    });
  }

  // ─── Create dialog ────────────────────────────────────────────────────────
  function _openCreateDialog() {
    const modal = document.getElementById('proj-create-modal');
    if (!modal) return;
    modal.querySelector('#proj-create-name').value = '';
    modal.querySelector('#proj-create-emoji').value = '📁';
    modal.querySelector('#proj-create-desc').value = '';
    modal.querySelector('.proj-modal-error').textContent = '';
    modal.style.display = 'flex';
    modal.querySelector('#proj-create-name').focus();
  }

  // ─── Preferred Model & Endpoint Info ──────────────────────────────────────
  async function _getPreferredModelInfo() {
    // 1. Check pending chat in session module
    if (window.sessionModule && window.sessionModule.getPendingChat) {
      const pending = window.sessionModule.getPendingChat();
      if (pending && pending.url && pending.modelId) {
        return {
          endpoint_url: pending.url,
          model: pending.modelId,
          endpoint_id: pending.endpointId || ''
        };
      }
    }
    // 2. Check active session
    if (window.sessionModule && window.sessionModule.getCurrentSessionId && window.sessionModule.getSessions) {
      const currentId = window.sessionModule.getCurrentSessionId();
      const sessions = window.sessionModule.getSessions() || [];
      const current = sessions.find(s => s.id === currentId);
      if (current && current.endpoint_url && current.model) {
        return {
          endpoint_url: current.endpoint_url,
          model: current.model,
          endpoint_id: current.endpoint_id || ''
        };
      }
    }
    // 3. Fetch default chat config
    try {
      const r = await fetch('/api/default-chat');
      if (r.ok) {
        const d = await r.json();
        if (d && d.endpoint_url && d.model) {
          return {
            endpoint_url: d.endpoint_url,
            model: d.model,
            endpoint_id: d.endpoint_id || ''
          };
        }
      }
    } catch (_) {}
    // 4. Fallback to any session with model info
    if (window.sessionModule && window.sessionModule.getSessions) {
      const sessions = window.sessionModule.getSessions() || [];
      const withModel = sessions.filter(s => s.endpoint_url && s.model);
      if (withModel.length > 0) {
        const last = withModel[0];
        return {
          endpoint_url: last.endpoint_url,
          model: last.model,
          endpoint_id: last.endpoint_id || ''
        };
      }
    }
    return null;
  }

  // ─── New chat in project ──────────────────────────────────────────────────
  async function _newChatInProject(projectId) {
    const modelInfo = await _getPreferredModelInfo();
    const form = new FormData();
    form.append('name', '');
    form.append('project_id', projectId);
    if (modelInfo) {
      form.append('endpoint_url', modelInfo.endpoint_url);
      form.append('model', modelInfo.model);
      if (modelInfo.endpoint_id) {
        form.append('endpoint_id', modelInfo.endpoint_id);
      }
      form.append('skip_validation', 'true');
    }
    try {
      const r = await fetch('/api/session', { method: 'POST', body: form });
      const data = await r.json();
      if (data.id) {
        // Re-load sessions to pick up the new one
        if (window.sessionModule && window.sessionModule.loadSessions) {
          await window.sessionModule.loadSessions();
        }
        if (window.sessionModule && window.sessionModule.selectSession) {
          window.sessionModule.selectSession(data.id);
        }
      }
    } catch (e) {
      alert('Failed to create chat: ' + e.message);
    }
  }


  // ─── Project panel (settings modal) ──────────────────────────────────────
  async function openProjectPanel(projectId) {
    _panelProjectId = projectId;
    _panelTab = 'instructions';

    const panel = document.getElementById('proj-panel');
    if (!panel) return;

    const p = _projects.find(x => x.id === projectId);
    if (!p) return;

    panel.querySelector('#proj-panel-title').textContent = `${p.emoji || '📁'} ${p.name}`;
    panel.querySelector('#proj-panel-name').value = p.name;
    panel.querySelector('#proj-panel-emoji').value = p.emoji || '📁';
    panel.querySelector('#proj-panel-desc').value = p.description || '';
    panel.querySelector('#proj-panel-instructions').value = p.custom_instructions || '';

    panel.style.display = 'flex';
    _switchPanelTab('instructions');
    await _loadPanelFiles(projectId);
  }

  function _closePanelWithoutSave() {
    document.getElementById('proj-panel').style.display = 'none';
    _panelProjectId = null;
  }

  function _switchPanelTab(tab) {
    _panelTab = tab;
    const panel = document.getElementById('proj-panel');
    panel.querySelectorAll('.proj-panel-tab').forEach(t => {
      t.classList.toggle('proj-panel-tab--active', t.dataset.tab === tab);
    });
    panel.querySelectorAll('.proj-panel-content').forEach(c => {
      c.style.display = c.dataset.tab === tab ? 'block' : 'none';
    });
  }

  async function _loadPanelFiles(projectId) {
    const list = document.getElementById('proj-files-list');
    if (!list) return;
    list.innerHTML = '<div class="proj-files-loading">Loading…</div>';
    try {
      _panelFiles = await _api('GET', `/api/projects/${projectId}/files`);
      _renderPanelFiles();
    } catch (e) {
      list.innerHTML = `<div class="proj-files-error">Failed to load files: ${e.message}</div>`;
    }
  }

  function _renderPanelFiles() {
    const list = document.getElementById('proj-files-list');
    if (!list) return;
    if (_panelFiles.length === 0) {
      list.innerHTML = `<div class="proj-files-empty">No files yet. Upload documents to give the AI context for every chat in this project.</div>`;
      return;
    }
    list.innerHTML = _panelFiles.map(f => `
      <div class="proj-file-item" data-fid="${f.id}">
        <div class="proj-file-icon">${_fileIcon(f.filename)}</div>
        <div class="proj-file-info">
          <div class="proj-file-name">${f.filename}</div>
          <div class="proj-file-meta">${_fmtSize(f.file_size)} · ${(f.char_count||0).toLocaleString()} chars</div>
        </div>
        <button class="proj-file-del" data-fid="${f.id}" title="Remove file">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>
          </svg>
        </button>
      </div>
    `).join('');
    list.querySelectorAll('.proj-file-del').forEach(btn => {
      btn.addEventListener('click', () => _deleteFile(btn.dataset.fid));
    });
  }

  function _fileIcon(filename) {
    const ext = (filename || '').split('.').pop().toLowerCase();
    const map = { pdf: '📄', md: '📝', txt: '📄', py: '🐍', js: '📜', ts: '📜',
                  csv: '📊', json: '🗂', html: '🌐', css: '🎨', sql: '🗃', yaml: '⚙', yml: '⚙' };
    return map[ext] || '📎';
  }

  function _fmtSize(bytes) {
    if (!bytes) return '?';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  }

  async function _deleteFile(fileId) {
    if (!_panelProjectId) return;
    if (!confirm('Remove this file from the knowledge base?')) return;
    try {
      await _api('DELETE', `/api/projects/${_panelProjectId}/files/${fileId}`);
      _panelFiles = _panelFiles.filter(f => f.id !== fileId);
      _renderPanelFiles();
      // Update count badge
      const p = _projects.find(x => x.id === _panelProjectId);
      if (p) { p.file_count = Math.max(0, (p.file_count || 1) - 1); _renderSidebar(_lastSessions); }
    } catch (e) {
      alert('Failed to delete file: ' + e.message);
    }
  }

  async function _uploadFile(input) {
    if (!_panelProjectId || !input.files.length) return;
    const file = input.files[0];
    const btn = document.getElementById('proj-upload-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Uploading…'; }

    const form = new FormData();
    form.append('file', file);
    try {
      const saved = await fetch(`/api/projects/${_panelProjectId}/files`, {
        method: 'POST', body: form,
      }).then(r => r.json());
      _panelFiles.push(saved);
      _renderPanelFiles();
      const p = _projects.find(x => x.id === _panelProjectId);
      if (p) { p.file_count = (p.file_count || 0) + 1; _renderSidebar(_lastSessions); }
    } catch (e) {
      alert('Upload failed: ' + e.message);
    } finally {
      input.value = '';
      if (btn) { btn.disabled = false; btn.textContent = '+ Upload File'; }
    }
  }

  async function _savePanelChanges() {
    if (!_panelProjectId) return;
    const panel = document.getElementById('proj-panel');
    const name = panel.querySelector('#proj-panel-name').value.trim();
    const emoji = panel.querySelector('#proj-panel-emoji').value.trim() || '📁';
    const description = panel.querySelector('#proj-panel-desc').value.trim();
    const custom_instructions = panel.querySelector('#proj-panel-instructions').value.trim();

    try {
      const updated = await _api('PATCH', `/api/projects/${_panelProjectId}`, {
        name, emoji, description, custom_instructions,
      });
      const idx = _projects.findIndex(p => p.id === _panelProjectId);
      if (idx >= 0) Object.assign(_projects[idx], updated);
      panel.querySelector('#proj-panel-title').textContent = `${emoji} ${name}`;
      _renderSidebar(_lastSessions);
      _showSaveToast();
    } catch (e) {
      alert('Failed to save: ' + e.message);
    }
  }

  function _showSaveToast() {
    const t = document.getElementById('proj-save-toast');
    if (!t) return;
    t.classList.add('proj-toast--visible');
    setTimeout(() => t.classList.remove('proj-toast--visible'), 2000);
  }

  async function _deleteProject() {
    if (!_panelProjectId) return;
    const p = _projects.find(x => x.id === _panelProjectId);
    if (!confirm(`Delete project "${p?.name}"? Chats won't be deleted, but they'll be removed from the project.`)) return;
    try {
      await _api('DELETE', `/api/projects/${_panelProjectId}`);
      _projects = _projects.filter(x => x.id !== _panelProjectId);
      _closePanelWithoutSave();
      _renderSidebar(_lastSessions);
    } catch (e) {
      alert('Failed to delete project: ' + e.message);
    }
  }

  // ─── Last sessions cache (for re-renders without refetch) ─────────────────
  let _lastSessions = [];

  // ─── Public API ───────────────────────────────────────────────────────────
  async function load() {
    try {
      _projects = await _api('GET', '/api/projects');
    } catch (e) {
      console.warn('[Projects] failed to load:', e);
      _projects = [];
    }
    _renderSidebar(_lastSessions);
    _initModal();
    _initPanel();
    _initTabs();
  }

  function onSessionsLoaded(sessions) {
    _lastSessions = sessions || [];
    _renderSidebar(_lastSessions);
  }

  function getActiveProjectId() {
    return _currentSessionProjectId;
  }

  function onSessionSelected(session) {
    _currentSessionProjectId = session?.project_id || null;
  }

  // ─── Modal (create project) ───────────────────────────────────────────────
  function _initModal() {
    const modal = document.getElementById('proj-create-modal');
    if (!modal || modal.dataset.initialized) return;
    modal.dataset.initialized = '1';

    modal.querySelector('#proj-create-cancel')?.addEventListener('click', () => {
      modal.style.display = 'none';
    });

    modal.querySelector('#proj-create-submit')?.addEventListener('click', async () => {
      const name = modal.querySelector('#proj-create-name').value.trim();
      if (!name) {
        modal.querySelector('.proj-modal-error').textContent = 'Name is required.';
        return;
      }
      const emoji = modal.querySelector('#proj-create-emoji').value.trim() || '📁';
      const description = modal.querySelector('#proj-create-desc').value.trim();
      try {
        const p = await _api('POST', '/api/projects', { name, emoji, description });
        _projects.unshift(p);
        _expandedIds.add(p.id);
        _save_expanded();
        modal.style.display = 'none';
        _renderSidebar(_lastSessions);
        openProjectPanel(p.id);
      } catch (e) {
        modal.querySelector('.proj-modal-error').textContent = e.message;
      }
    });

    modal.querySelector('#proj-create-name')?.addEventListener('keydown', e => {
      if (e.key === 'Enter') modal.querySelector('#proj-create-submit').click();
      if (e.key === 'Escape') modal.style.display = 'none';
    });

    modal.addEventListener('click', e => {
      if (e.target === modal) modal.style.display = 'none';
    });
  }

  // ─── Panel init ───────────────────────────────────────────────────────────
  function _initPanel() {
    const panel = document.getElementById('proj-panel');
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = '1';

    // Close button
    panel.querySelector('#proj-panel-close')?.addEventListener('click', _closePanelWithoutSave);
    panel.addEventListener('click', e => { if (e.target === panel) _closePanelWithoutSave(); });

    // Tabs
    panel.querySelectorAll('.proj-panel-tab').forEach(tab => {
      tab.addEventListener('click', () => _switchPanelTab(tab.dataset.tab));
    });

    // Save button
    panel.querySelector('#proj-panel-save')?.addEventListener('click', _savePanelChanges);

    // Delete button
    panel.querySelector('#proj-panel-delete')?.addEventListener('click', _deleteProject);

    // File upload
    const uploadInput = panel.querySelector('#proj-file-input');
    const uploadBtn = panel.querySelector('#proj-upload-btn');
    uploadBtn?.addEventListener('click', () => uploadInput?.click());
    uploadInput?.addEventListener('change', () => _uploadFile(uploadInput));

    // Drag-and-drop on knowledge tab
    const dropzone = panel.querySelector('#proj-dropzone');
    if (dropzone) {
      dropzone.addEventListener('dragover', e => { e.preventDefault(); dropzone.classList.add('proj-dropzone--hover'); });
      dropzone.addEventListener('dragleave', () => dropzone.classList.remove('proj-dropzone--hover'));
      dropzone.addEventListener('drop', e => {
        e.preventDefault();
        dropzone.classList.remove('proj-dropzone--hover');
        if (e.dataTransfer.files.length) {
          const dt = new DataTransfer();
          dt.items.add(e.dataTransfer.files[0]);
          if (uploadInput) { uploadInput.files = dt.files; _uploadFile(uploadInput); }
        }
      });
    }
  }

  // ─── Mode switcher tabs ───────────────────────────────────────────────────
  function _initTabs() {
    const chatBtn = document.getElementById('cowork-tab-chat');
    const coworkBtn = document.getElementById('cowork-tab-cowork');
    const codeBtn = document.getElementById('cowork-tab-code');

    const sessionsSec = document.getElementById('sessions-section');
    const projectsSec = document.getElementById('projects-sidebar-section');

    function applyMode(mode) {
      if (mode === 'chat') {
        chatBtn?.classList.add('cowork-tab--active');
        coworkBtn?.classList.remove('cowork-tab--active');
        if (sessionsSec) sessionsSec.style.display = '';
        projectsSec?.classList.remove('cowork-visible');
        localStorage.setItem('fahmikun-sidebar-mode', 'chat');
      } else if (mode === 'cowork') {
        chatBtn?.classList.remove('cowork-tab--active');
        coworkBtn?.classList.add('cowork-tab--active');
        if (sessionsSec) sessionsSec.style.display = 'none';
        projectsSec?.classList.add('cowork-visible');
        localStorage.setItem('fahmikun-sidebar-mode', 'cowork');
      }
    }

    chatBtn?.addEventListener('click', () => applyMode('chat'));
    coworkBtn?.addEventListener('click', () => applyMode('cowork'));
    codeBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (window.terminalModule && window.terminalModule.openTerminal) {
        window.terminalModule.openTerminal({ runOpenCode: true });
      } else {
        console.warn('[Projects] terminalModule is not loaded yet');
      }
    });

    const savedMode = localStorage.getItem('fahmikun-sidebar-mode') || 'chat';
    applyMode(savedMode);
  }

  return { load, onSessionsLoaded, onSessionSelected, getActiveProjectId, openProjectPanel };
})();

// Expose globally so other modules (app.js, sessions.js) can access it
window.Projects = Projects;
