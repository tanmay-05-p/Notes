/* Notes App (Vanilla JS)
   - LocalStorage persistence
   - Create/Edit/Delete with autosave
   - Search (debounced), Sort, Pin/Unpin
   - Basic markdown (**bold**, *italic*)
   - Copy to clipboard, toast notifications
   - Dark mode preference stored
*/

(() => {
  "use strict";

  const STORAGE_KEYS = {
    notes: "notesApp.notes.v1",
    theme: "notesApp.theme.v1",
  };

  const els = {
    // Sidebar
    sidebar: document.getElementById("sidebar"),
    sidebarBackdrop: document.getElementById("sidebarBackdrop"),
    openSidebarBtn: document.getElementById("openSidebarBtn"),
    closeSidebarBtn: document.getElementById("closeSidebarBtn"),

    navAll: document.getElementById("navAll"),
    navPinned: document.getElementById("navPinned"),
    countAll: document.getElementById("countAll"),
    countPinned: document.getElementById("countPinned"),

    // Top controls
    searchInput: document.getElementById("searchInput"),
    clearSearchBtn: document.getElementById("clearSearchBtn"),
    sortSelect: document.getElementById("sortSelect"),
    themeToggleBtn: document.getElementById("themeToggleBtn"),
    themeToggleIcon: document.getElementById("themeToggleIcon"),

    // Content
    notesGrid: document.getElementById("notesGrid"),
    emptyState: document.getElementById("emptyState"),
    emptyAddBtn: document.getElementById("emptyAddBtn"),

    // FAB
    addNoteFab: document.getElementById("addNoteFab"),

    // Note modal
    noteModal: document.getElementById("noteModal"),
    noteModalTitle: document.getElementById("noteModalTitle"),
    noteModalSub: document.getElementById("noteModalSub"),
    closeNoteModalBtn: document.getElementById("closeNoteModalBtn"),
    noteTitleInput: document.getElementById("noteTitleInput"),
    noteContentInput: document.getElementById("noteContentInput"),
    charCounter: document.getElementById("charCounter"),
    markdownPreview: document.getElementById("markdownPreview"),
    copyBtn: document.getElementById("copyBtn"),
    doneBtn: document.getElementById("doneBtn"),
    deleteFromModalBtn: document.getElementById("deleteFromModalBtn"),
    pinFromModalBtn: document.getElementById("pinFromModalBtn"),
    pinFromModalLabel: document.getElementById("pinFromModalLabel"),
    noteCreatedPill: document.getElementById("noteCreatedPill"),
    noteCreatedText: document.getElementById("noteCreatedText"),
    notePinnedPill: document.getElementById("notePinnedPill"),

    // Confirm modal
    confirmModal: document.getElementById("confirmModal"),
    closeConfirmBtn: document.getElementById("closeConfirmBtn"),
    cancelDeleteBtn: document.getElementById("cancelDeleteBtn"),
    confirmDeleteBtn: document.getElementById("confirmDeleteBtn"),
    confirmNoteTitle: document.getElementById("confirmNoteTitle"),
    confirmNoteSnippet: document.getElementById("confirmNoteSnippet"),

    // Toasts
    toasts: document.getElementById("toasts"),
  };

  /** @typedef {{id:string,title:string,content:string,createdAt:number,updatedAt:number,pinned:boolean}} Note */

  const state = {
    notes: /** @type {Note[]} */ ([]),
    filter: /** @type {"all"|"pinned"} */ ("all"),
    search: "",
    sort: /** @type {"latest"|"oldest"} */ ("latest"),
    theme: /** @type {"dark"|"light"} */ ("dark"),
    editingId: /** @type {string|null} */ (null),
    pendingDeleteId: /** @type {string|null} */ (null),
  };

  // ---------- Utilities ----------
  const clampText = (s, max) => (s.length <= max ? s : `${s.slice(0, Math.max(0, max - 1))}…`);

  const formatDateTime = (ms) => {
    try {
      return new Intl.DateTimeFormat(undefined, {
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(ms));
    } catch {
      return new Date(ms).toLocaleString();
    }
  };

  const uid = () => {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  };

  const debounce = (fn, waitMs) => {
    let t = null;
    return (...args) => {
      if (t) window.clearTimeout(t);
      t = window.setTimeout(() => fn(...args), waitMs);
    };
  };

  const escapeHtml = (s) =>
    s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");

  // Basic markdown: **bold**, *italic* (plus newlines)
  const renderMarkdown = (raw) => {
    const safe = escapeHtml(raw);
    const bolded = safe.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    const italiced = bolded.replace(/\*(.+?)\*/g, "<em>$1</em>");
    return italiced.replace(/\n/g, "<br />");
  };

  const toast = (type, title, sub) => {
    const icons = {
      success: "fa-solid fa-check",
      info: "fa-solid fa-circle-info",
      danger: "fa-solid fa-triangle-exclamation",
    };
    const iconClass = icons[type] || icons.info;

    const node = document.createElement("div");
    node.className = "toast";
    node.innerHTML = `
      <div class="toast__icon" aria-hidden="true"><i class="${iconClass}"></i></div>
      <div>
        <div class="toast__title">${escapeHtml(title)}</div>
        <div class="toast__sub">${escapeHtml(sub || "")}</div>
      </div>
      <button class="toast__close" type="button" aria-label="Dismiss">
        <i class="fa-solid fa-xmark"></i>
      </button>
    `;

    const closeBtn = node.querySelector(".toast__close");
    const remove = () => {
      node.style.opacity = "0";
      node.style.transform = "translateY(-6px)";
      window.setTimeout(() => node.remove(), 160);
    };

    closeBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      remove();
    });

    els.toasts.appendChild(node);
    window.setTimeout(remove, 3200);
  };

  const loadNotes = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.notes);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map((n) => ({
          id: String(n.id || uid()),
          title: String(n.title || ""),
          content: String(n.content || ""),
          createdAt: Number(n.createdAt || Date.now()),
          updatedAt: Number(n.updatedAt || n.createdAt || Date.now()),
          pinned: Boolean(n.pinned),
        }))
        .filter((n) => n.id);
    } catch {
      return [];
    }
  };

  const saveNotes = () => {
    localStorage.setItem(STORAGE_KEYS.notes, JSON.stringify(state.notes));
  };

  const loadTheme = () => {
    const t = localStorage.getItem(STORAGE_KEYS.theme);
    return t === "light" ? "light" : "dark";
  };

  const applyTheme = (theme) => {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(STORAGE_KEYS.theme, theme);
    if (els.themeToggleIcon) {
      els.themeToggleIcon.className = theme === "light" ? "fa-solid fa-moon" : "fa-solid fa-sun";
    }
  };

  const setActiveNav = () => {
    const allActive = state.filter === "all";
    els.navAll.classList.toggle("is-active", allActive);
    els.navPinned.classList.toggle("is-active", !allActive);
  };

  const closeSidebarMobile = () => {
    els.sidebar.classList.remove("is-open");
    els.sidebarBackdrop.hidden = true;
  };

  const openSidebarMobile = () => {
    els.sidebar.classList.add("is-open");
    els.sidebarBackdrop.hidden = false;
  };

  const isMobile = () => window.matchMedia && window.matchMedia("(max-width: 760px)").matches;

  const openModal = (overlayEl) => {
    overlayEl.hidden = false;
    document.body.style.overflow = "hidden";
  };

  const closeModal = (overlayEl) => {
    overlayEl.hidden = true;
    document.body.style.overflow = "";
  };

  // ---------- Notes ops ----------
  const getNoteById = (id) => state.notes.find((n) => n.id === id) || null;

  const createNote = () => {
    const now = Date.now();
    const note = {
      id: uid(),
      title: "",
      content: "",
      createdAt: now,
      updatedAt: now,
      pinned: false,
    };
    state.notes.unshift(note);
    saveNotes();
    toast("success", "Note created", "Start typing — it autosaves.");
    return note;
  };

  const updateNote = (id, patch) => {
    const idx = state.notes.findIndex((n) => n.id === id);
    if (idx === -1) return;
    state.notes[idx] = {
      ...state.notes[idx],
      ...patch,
      updatedAt: Date.now(),
    };
    saveNotes();
  };

  const deleteNote = (id) => {
    const idx = state.notes.findIndex((n) => n.id === id);
    if (idx === -1) return;
    const [removed] = state.notes.splice(idx, 1);
    saveNotes();
    toast("danger", "Note deleted", removed?.title?.trim() ? `"${removed.title.trim()}" removed.` : "Your note was removed.");
  };

  const togglePin = (id) => {
    const note = getNoteById(id);
    if (!note) return;
    updateNote(id, { pinned: !note.pinned });
    toast("info", note.pinned ? "Unpinned" : "Pinned", note.pinned ? "Moved to All Notes." : "Stays on top.");
  };

  // ---------- Rendering ----------
  const getVisibleNotes = () => {
    const q = state.search.trim().toLowerCase();
    let notes = [...state.notes];

    if (state.filter === "pinned") notes = notes.filter((n) => n.pinned);

    if (q) {
      notes = notes.filter((n) => (n.title || "").toLowerCase().includes(q) || (n.content || "").toLowerCase().includes(q));
    }

    // Pinned always first, then sort by createdAt according to sort option
    notes.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (state.sort === "oldest") return a.createdAt - b.createdAt;
      return b.createdAt - a.createdAt;
    });

    return notes;
  };

  const updateCounts = () => {
    const all = state.notes.length;
    const pinned = state.notes.filter((n) => n.pinned).length;
    els.countAll.textContent = String(all);
    els.countPinned.textContent = String(pinned);
  };

  const renderEmpty = (visibleCount) => {
    const isEmpty = visibleCount === 0;
    els.emptyState.hidden = !isEmpty;
    els.notesGrid.style.display = isEmpty ? "none" : "grid";
  };

  const renderNotes = () => {
    updateCounts();
    const visible = getVisibleNotes();
    renderEmpty(visible.length);

    els.notesGrid.innerHTML = "";
    for (const note of visible) {
      const card = document.createElement("article");
      card.className = "note-card";
      card.setAttribute("data-id", note.id);
      card.tabIndex = 0;
      card.setAttribute("role", "button");
      card.setAttribute("aria-label", "Open note");

      const title = note.title?.trim() ? note.title.trim() : "Untitled note";
      const content = note.content?.trim() ? note.content.trim() : "No content yet…";

      card.innerHTML = `
        ${note.pinned ? `<div class="pin-badge" aria-hidden="true"><i class="fa-solid fa-thumbtack"></i></div>` : ""}
        <div class="note-card__top">
          <div class="note-card__title">${escapeHtml(title)}</div>
        </div>
        <div class="note-card__content">${renderMarkdown(clampText(content, 320))}</div>
        <div class="note-card__meta">
          <span><i class="fa-regular fa-clock"></i> ${escapeHtml(formatDateTime(note.createdAt))}</span>
        </div>
        <div class="note-card__actions" aria-label="Note actions">
          <button class="mini-btn" type="button" data-action="pin" aria-label="${note.pinned ? "Unpin note" : "Pin note"}">
            <i class="fa-solid fa-thumbtack"></i>
          </button>
          <button class="mini-btn" type="button" data-action="delete" aria-label="Delete note">
            <i class="fa-regular fa-trash-can"></i>
          </button>
        </div>
      `;

      els.notesGrid.appendChild(card);
    }
  };

  // ---------- Modal (Add/Edit) ----------
  const setCharCounter = () => {
    const len = (els.noteContentInput.value || "").length;
    els.charCounter.textContent = `${len} chars`;
  };

  const refreshPreview = () => {
    const raw = els.noteContentInput.value || "";
    const title = els.noteTitleInput.value || "";
    const combined = raw.trim().length ? raw : "*Start typing to see preview…*";
    els.markdownPreview.innerHTML = renderMarkdown(combined);
    setCharCounter();

    // Subheader updates (subtle)
    els.noteModalSub.textContent = title.trim() || raw.trim() ? "Autosaves while typing" : "Autosaves while typing";
  };

  const openEditorFor = (note) => {
    state.editingId = note.id;
    const isExisting = Boolean(getNoteById(note.id));

    els.noteModalTitle.textContent = isExisting ? "Edit Note" : "New Note";
    els.noteTitleInput.value = note.title || "";
    els.noteContentInput.value = note.content || "";

    els.noteCreatedPill.hidden = false;
    els.noteCreatedText.textContent = formatDateTime(note.createdAt);

    els.notePinnedPill.hidden = !note.pinned;
    els.deleteFromModalBtn.hidden = false;
    els.pinFromModalBtn.hidden = false;
    els.pinFromModalLabel.textContent = note.pinned ? "Unpin" : "Pin";

    refreshPreview();
    openModal(els.noteModal);
    window.setTimeout(() => els.noteTitleInput.focus(), 0);
  };

  const openNewNote = () => {
    const note = createNote();
    renderNotes();
    openEditorFor(note);
  };

  const closeEditor = () => {
    closeModal(els.noteModal);
    state.editingId = null;
  };

  // Autosave (debounced while typing)
  const autosave = debounce(() => {
    if (!state.editingId) return;
    const title = els.noteTitleInput.value || "";
    const content = els.noteContentInput.value || "";
    updateNote(state.editingId, { title, content });
    renderNotes();
  }, 250);

  // ---------- Delete confirmation ----------
  const openConfirmDelete = (noteId) => {
    const note = getNoteById(noteId);
    if (!note) return;
    state.pendingDeleteId = noteId;
    els.confirmNoteTitle.textContent = note.title?.trim() ? note.title.trim() : "Untitled note";
    els.confirmNoteSnippet.textContent = note.content?.trim() ? clampText(note.content.trim(), 120) : "No content.";
    openModal(els.confirmModal);
  };

  const closeConfirmDelete = () => {
    closeModal(els.confirmModal);
    state.pendingDeleteId = null;
  };

  // ---------- Events ----------
  const bindEvents = () => {
    // Sidebar (mobile)
    els.openSidebarBtn.addEventListener("click", () => openSidebarMobile());
    els.closeSidebarBtn.addEventListener("click", () => closeSidebarMobile());
    els.sidebarBackdrop.addEventListener("click", () => closeSidebarMobile());

    // Nav
    els.navAll.addEventListener("click", () => {
      state.filter = "all";
      setActiveNav();
      renderNotes();
      if (isMobile()) closeSidebarMobile();
    });
    els.navPinned.addEventListener("click", () => {
      state.filter = "pinned";
      setActiveNav();
      renderNotes();
      if (isMobile()) closeSidebarMobile();
    });

    // Search
    const applySearch = debounce(() => {
      state.search = els.searchInput.value || "";
      els.clearSearchBtn.hidden = !state.search.length;
      renderNotes();
    }, 220);

    els.searchInput.addEventListener("input", applySearch);
    els.clearSearchBtn.addEventListener("click", () => {
      els.searchInput.value = "";
      state.search = "";
      els.clearSearchBtn.hidden = true;
      renderNotes();
      els.searchInput.focus();
    });

    // Sort
    els.sortSelect.addEventListener("change", () => {
      state.sort = els.sortSelect.value === "oldest" ? "oldest" : "latest";
      renderNotes();
    });

    // Theme toggle
    els.themeToggleBtn.addEventListener("click", () => {
      applyTheme(state.theme === "light" ? "dark" : "light");
    });

    // Add note
    els.addNoteFab.addEventListener("click", openNewNote);
    els.emptyAddBtn.addEventListener("click", openNewNote);

    // Notes grid actions (event delegation)
    els.notesGrid.addEventListener("click", (e) => {
      const target = /** @type {HTMLElement} */ (e.target);
      const card = target.closest(".note-card");
      if (!card) return;

      const id = card.getAttribute("data-id");
      if (!id) return;

      const actionBtn = target.closest("button[data-action]");
      if (actionBtn) {
        e.stopPropagation();
        const action = actionBtn.getAttribute("data-action");
        if (action === "pin") {
          togglePin(id);
          renderNotes();
          return;
        }
        if (action === "delete") {
          openConfirmDelete(id);
          return;
        }
      }

      const note = getNoteById(id);
      if (note) openEditorFor(note);
    });

    els.notesGrid.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const target = /** @type {HTMLElement} */ (e.target);
      const card = target.closest(".note-card");
      if (!card) return;
      e.preventDefault();
      const id = card.getAttribute("data-id");
      if (!id) return;
      const note = getNoteById(id);
      if (note) openEditorFor(note);
    });

    // Note modal close
    els.closeNoteModalBtn.addEventListener("click", closeEditor);
    els.noteModal.addEventListener("click", (e) => {
      if (e.target === els.noteModal) closeEditor();
    });

    // Editor inputs
    els.noteTitleInput.addEventListener("input", () => {
      refreshPreview();
      autosave();
    });
    els.noteContentInput.addEventListener("input", () => {
      refreshPreview();
      autosave();
    });

    // Done button
    els.doneBtn.addEventListener("click", () => {
      if (state.editingId) {
        // Ensure last save
        updateNote(state.editingId, {
          title: els.noteTitleInput.value || "",
          content: els.noteContentInput.value || "",
        });
        saveNotes();
        renderNotes();
        toast("success", "Saved", "Your note is up to date.");
      }
      closeEditor();
    });

    // Pin from modal
    els.pinFromModalBtn.addEventListener("click", () => {
      if (!state.editingId) return;
      togglePin(state.editingId);
      const note = getNoteById(state.editingId);
      if (!note) return;
      els.notePinnedPill.hidden = !note.pinned;
      els.pinFromModalLabel.textContent = note.pinned ? "Unpin" : "Pin";
      renderNotes();
    });

    // Delete from modal
    els.deleteFromModalBtn.addEventListener("click", () => {
      if (!state.editingId) return;
      openConfirmDelete(state.editingId);
    });

    // Copy
    els.copyBtn.addEventListener("click", async () => {
      const text = `${(els.noteTitleInput.value || "").trim()}\n\n${els.noteContentInput.value || ""}`.trim();
      try {
        await navigator.clipboard.writeText(text);
        toast("success", "Copied", "Note copied to clipboard.");
      } catch {
        toast("danger", "Copy failed", "Your browser blocked clipboard access.");
      }
    });

    // Confirm modal controls
    els.closeConfirmBtn.addEventListener("click", closeConfirmDelete);
    els.cancelDeleteBtn.addEventListener("click", closeConfirmDelete);
    els.confirmModal.addEventListener("click", (e) => {
      if (e.target === els.confirmModal) closeConfirmDelete();
    });

    els.confirmDeleteBtn.addEventListener("click", () => {
      const id = state.pendingDeleteId;
      if (!id) return;
      const deletingCurrentlyOpen = state.editingId === id;
      deleteNote(id);
      renderNotes();
      closeConfirmDelete();
      if (deletingCurrentlyOpen) closeEditor();
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        els.searchInput.focus();
      }
      if (e.key === "Escape") {
        if (!els.confirmModal.hidden) closeConfirmDelete();
        else if (!els.noteModal.hidden) closeEditor();
        else if (isMobile() && els.sidebar.classList.contains("is-open")) closeSidebarMobile();
      }
    });

    // Keep sidebar/backdrop consistent on resize
    window.addEventListener(
      "resize",
      debounce(() => {
        if (!isMobile()) {
          els.sidebar.classList.remove("is-open");
          els.sidebarBackdrop.hidden = true;
        }
      }, 120),
    );
  };

  const init = () => {
    // Theme
    applyTheme(loadTheme());

    // Notes
    state.notes = loadNotes();
    setActiveNav();
    renderNotes();

    // Ensure modals closed on load
    els.noteModal.hidden = true;
    els.confirmModal.hidden = true;
    els.sidebarBackdrop.hidden = true;

    // Modal defaults (hide edit-only actions until editor opens)
    els.deleteFromModalBtn.hidden = true;
    els.pinFromModalBtn.hidden = true;
    els.noteCreatedPill.hidden = true;
    els.notePinnedPill.hidden = true;

    // Search clear initial
    els.clearSearchBtn.hidden = true;

    refreshPreview();
    bindEvents();
  };

  init();
})();

