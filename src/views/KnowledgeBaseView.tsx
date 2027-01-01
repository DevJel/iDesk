import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Eye,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { KnowledgeArticle } from '../types';
import { formatRelativeTime, getArticleKbId, nextArticleKbId } from '../utils';
import { KbAiOrganizerModal } from '../components/KbAiOrganizerModal';
import {
  btnPrimary,
  btnSecondary,
  EmptyState,
  fieldClass,
  InputLabel,
  LoadingButton,
  Modal,
} from '../components/ui';

export function KnowledgeBaseView() {
  const {
    state,
    currentAgent,
    saveArticle,
    deleteArticle,
    voteArticle,
    incrementArticleViews,
    runAiVectorize,
    notify,
    confirm,
    can,
  } = useWorkspace();

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'All' | KnowledgeArticle['status']>('All');
  const [selectedId, setSelectedId] = useState<string | null>(state.articles[0]?.id || null);
  const [mobileReaderOpen, setMobileReaderOpen] = useState(false);
  const [portalMode, setPortalMode] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [organizerOpen, setOrganizerOpen] = useState(false);
  const [editing, setEditing] = useState<KnowledgeArticle | null>(null);
  const [indexingAi, setIndexingAi] = useState(false);

  const kbVectorCount = useMemo(
    () => (state.vectorIndex || []).filter((v) => v.kind === 'kb').length,
    [state.vectorIndex]
  );

  const handleReindexAi = async () => {
    setIndexingAi(true);
    const res = await runAiVectorize();
    setIndexingAi(false);
    if (res.ok) {
      notify(
        `Indexed ${res.kbCount ?? 0} KB articles and ${res.ticketCount ?? 0} tickets for AI search.`,
        'success'
      );
    } else {
      notify(res.error || 'Could not re-index knowledge base for AI.', 'error');
    }
  };

  const [form, setForm] = useState({
    kbCode: '',
    title: '',
    category: 'Scheduling & Alerts',
    summary: '',
    body: '',
    tags: '',
    status: 'Published' as KnowledgeArticle['status'],
    visibility: 'All Users' as KnowledgeArticle['visibility'],
  });

  useEffect(() => {
    try {
      const targetId = window.sessionStorage.getItem('idesk_open_kb_id');
      if (targetId && state.articles.some((a) => a.id === targetId)) {
        setSelectedId(targetId);
        setMobileReaderOpen(true);
        window.sessionStorage.removeItem('idesk_open_kb_id');
      }
    } catch {
      // ignore storage access issues
    }
  }, [state.articles]);

  const kbCodeMap = useMemo(() => {
    const map = new Map<string, string>();
    state.articles.forEach((a, idx) => {
      map.set(a.id, getArticleKbId(a, idx));
    });
    return map;
  }, [state.articles]);

  const categories = useMemo(
    () => Array.from(new Set(state.articles.map((a) => a.category))),
    [state.articles]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.articles.filter((a) => {
      if (portalMode && (a.status !== 'Published' || a.visibility !== 'All Users')) return false;
      if (categoryFilter !== 'All' && a.category !== categoryFilter) return false;
      if (!portalMode && statusFilter !== 'All' && a.status !== statusFilter) return false;
      if (!q) return true;
      const kbId = kbCodeMap.get(a.id) || '';
      return `${kbId} ${a.title} ${a.summary} ${a.body} ${a.tags.join(' ')}`.toLowerCase().includes(q);
    });
  }, [state.articles, query, categoryFilter, statusFilter, portalMode, kbCodeMap]);

  const activeArticle = filtered.find((a) => a.id === selectedId) || filtered[0] || null;

  const openEditor = (article?: KnowledgeArticle) => {
    if (article) {
      setEditing(article);
      setForm({
        kbCode: kbCodeMap.get(article.id) || getArticleKbId(article),
        title: article.title,
        category: article.category,
        summary: article.summary,
        body: article.body,
        tags: article.tags.join(', '),
        status: article.status,
        visibility: article.visibility,
      });
    } else {
      setEditing(null);
      setForm({
        kbCode: nextArticleKbId(state.articles),
        title: '',
        category: categories[0] || 'General',
        summary: '',
        body: '',
        tags: '',
        status: 'Published',
        visibility: 'All Users',
      });
    }
    setEditorOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.body.trim()) return;
    const saved = saveArticle({
      ...(editing ? { id: editing.id } : {}),
      kbCode: form.kbCode.trim().toUpperCase() || nextArticleKbId(state.articles),
      title: form.title.trim(),
      category: form.category.trim() || 'General',
      summary: form.summary.trim() || form.body.slice(0, 110),
      body: form.body.trim(),
      tags: form.tags
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
      status: form.status,
      visibility: form.visibility,
      authorId: currentAgent.id,
    });
    setSelectedId(saved.id);
    setEditorOpen(false);
  };

  const renderReader = (showBack: boolean) =>
    activeArticle ? (
      <div className="mx-auto max-w-2xl">
        {showBack && (
          <button
            type="button"
            onClick={() => setMobileReaderOpen(false)}
            className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--primary)] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to articles
          </button>
        )}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--primary-ink)]">
              <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono-num text-[11px] font-semibold text-[var(--ink)]">
                {kbCodeMap.get(activeArticle.id) || getArticleKbId(activeArticle)}
              </span>
              <span>{activeArticle.category}</span>
            </div>
            <h3 className="mt-1 text-xl font-bold tracking-tight text-[var(--ink)] sm:text-2xl">
              {activeArticle.title}
            </h3>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--ink-3)]">
              <span>{activeArticle.status}</span>
              <span aria-hidden="true">·</span>
              <span>{activeArticle.visibility}</span>
              <span aria-hidden="true">·</span>
              <span>Updated {formatRelativeTime(activeArticle.updatedAt)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">{activeArticle.views} views</span>
            </div>
          </div>
          {!portalMode && can('manageKb') && (
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => openEditor(activeArticle)}
                className={btnSecondary}
              >
                Edit
              </button>
              <button
                type="button"
                aria-label="Delete article"
                onClick={async () => {
                  const ok = await confirm({
                    title: `Delete article "${activeArticle.title}"?`,
                    description: 'This Knowledge Base article will be removed permanently.',
                    confirmLabel: 'Yes, Delete',
                    cancelLabel: 'No',
                    tone: 'danger',
                  });
                  if (!ok) return;
                  deleteArticle(activeArticle.id);
                  setMobileReaderOpen(false);
                }}
                className="rounded-lg border border-[var(--line)] p-2 text-[var(--ink-3)] hover:bg-[var(--red-soft)] hover:text-[var(--red)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        <p className="mt-5 text-sm font-medium text-[var(--ink-2)]">{activeArticle.summary}</p>

        <div className="mt-6 whitespace-pre-wrap border-t border-[var(--line)] pt-6 text-sm leading-7 text-[var(--ink)]">
          {activeArticle.body}
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--line)] pt-5">
          <div className="text-xs font-medium text-[var(--ink-2)]">Was this article helpful?</div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => voteArticle(activeArticle.id, true)}
              className={btnSecondary}
            >
              <ThumbsUp className="h-3.5 w-3.5 text-[var(--green)]" />
              Yes ({activeArticle.helpfulYes})
            </button>
            <button
              type="button"
              onClick={() => voteArticle(activeArticle.id, false)}
              className={btnSecondary}
            >
              <ThumbsDown className="h-3.5 w-3.5 text-[var(--red)]" />
              No ({activeArticle.helpfulNo})
            </button>
          </div>
        </div>
      </div>
    ) : (
      <EmptyState icon={<BookOpen className="h-6 w-6" />} title="Select an article to read" />
    );

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      {/* Header Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--surface)] px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-[var(--ink)]">
            {portalMode ? 'Help Center Preview' : 'Knowledge Base'}
          </h2>
          <p className="text-xs text-[var(--ink-3)]">
            {portalMode
              ? 'Customer-facing view showing published public articles.'
              : 'Self-service guides, runbooks, and internal playbooks.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!portalMode && (can('manageKb') || can('manageAutomations')) && (
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-[var(--surface-2)] px-2 py-1 text-[11px] font-medium text-[var(--ink-2)]">
                <span className="font-mono-num">{kbVectorCount}</span> indexed
              </span>
              <LoadingButton
                type="button"
                loading={indexingAi}
                loadingText="Indexing…"
                onClick={handleReindexAi}
                className={btnSecondary}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Re-index for AI
              </LoadingButton>
            </div>
          )}
          <button type="button" onClick={() => setPortalMode((v) => !v)} className={btnSecondary}>
            <Eye className="h-3.5 w-3.5" />
            {portalMode ? 'Exit Preview' : 'Preview'}
          </button>
          {!portalMode && (can('manageKb') || can('manageAutomations')) && (
            <button
              type="button"
              onClick={() => setOrganizerOpen(true)}
              className={btnSecondary}
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--primary)]" />
              AI Organizer
            </button>
          )}
          {!portalMode && can('manageKb') && (
            <button type="button" onClick={() => openEditor()} className={btnPrimary}>
              <Plus className="h-3.5 w-3.5" />
              New Article
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Category Sidebar (md+) */}
        <aside className="hidden w-52 shrink-0 overflow-y-auto border-r border-[var(--line)] bg-[var(--surface)] p-3 md:block">
          <div className="mb-1.5 px-2 text-[11px] font-semibold text-[var(--ink-3)]">
            Categories
          </div>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => setCategoryFilter('All')}
              className={`w-full rounded-md px-2 py-1.5 text-left text-xs font-medium ${
                categoryFilter === 'All'
                  ? 'bg-[var(--primary-soft)] text-[var(--primary-ink)]'
                  : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
              }`}
            >
              All Articles
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`w-full truncate rounded-md px-2 py-1.5 text-left text-xs font-medium ${
                  categoryFilter === cat
                    ? 'bg-[var(--primary-soft)] text-[var(--primary-ink)]'
                    : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {!portalMode && (
            <>
              <div className="mt-5 mb-1.5 px-2 text-[11px] font-semibold text-[var(--ink-3)]">
                Status
              </div>
              <div className="space-y-0.5">
                {(['All', 'Published', 'Review', 'Draft', 'Archived'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`w-full rounded-md px-2 py-1.5 text-left text-xs font-medium ${
                      statusFilter === st
                        ? 'bg-[var(--surface-2)] text-[var(--ink)]'
                        : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </>
          )}
        </aside>

        {/* Article List — hidden on mobile/tablet when reader is open */}
        <div
          className={`${
            mobileReaderOpen ? 'hidden lg:flex' : 'flex'
          } w-full shrink-0 flex-col border-r border-[var(--line)] bg-[var(--bg)] lg:w-72 xl:w-80`}
        >
          <div className="space-y-2 border-b border-[var(--line)] p-3">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-3)]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search KB ID or articles..."
                className="h-8 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] pl-8 pr-2.5 text-xs focus:border-[var(--primary)] focus:outline-none"
              />
            </div>
            <div className="flex gap-2 md:hidden">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-8 flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-xs text-[var(--ink-2)]"
              >
                <option value="All">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              {!portalMode && (
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                  className="h-8 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-xs text-[var(--ink-2)]"
                >
                  <option value="All">All</option>
                  <option value="Published">Published</option>
                  <option value="Review">Review</option>
                  <option value="Draft">Draft</option>
                  <option value="Archived">Archived</option>
                </select>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[var(--line)]">
            {filtered.length === 0 ? (
              <EmptyState icon={<BookOpen className="h-5 w-5" />} title="No articles found" />
            ) : (
              filtered.map((article) => (
                <button
                  key={article.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(article.id);
                    incrementArticleViews(article.id);
                    setMobileReaderOpen(true);
                  }}
                  className={`block w-full p-3.5 text-left transition-colors ${
                    activeArticle?.id === article.id
                      ? 'lg:bg-[var(--primary-soft)]/60'
                      : 'hover:bg-[var(--surface)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--ink-3)]">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="shrink-0 rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-[var(--ink-2)]">
                        {kbCodeMap.get(article.id) || getArticleKbId(article)}
                      </span>
                      <span className="truncate">{article.category}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      {article.visibility === 'Agents Only' && <Lock className="h-3 w-3" />}
                      {article.status}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-semibold text-[var(--ink)]">
                    {article.title}
                  </div>
                  <div className="mt-1 font-mono-num text-[11px] text-[var(--ink-3)]">
                    {article.views} views · {article.helpfulYes} helpful
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Article Reader — visible full-pane on < lg when selected, docked on lg+ */}
        <article
          className={`${
            mobileReaderOpen ? 'block' : 'hidden lg:block'
          } min-w-0 flex-1 overflow-y-auto bg-[var(--surface)] p-4 sm:p-6`}
        >
          {renderReader(mobileReaderOpen)}
        </article>
      </div>

      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? 'Edit Article' : 'New Knowledge Base Article'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <InputLabel>KB ID</InputLabel>
              <input
                value={form.kbCode}
                onChange={(e) => setForm({ ...form, kbCode: e.target.value.toUpperCase() })}
                placeholder="KB-1007"
                className={`${fieldClass} font-mono-num`}
              />
            </div>
            <div className="sm:col-span-3">
              <InputLabel required>Title</InputLabel>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className={fieldClass}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <InputLabel>Category</InputLabel>
              <input
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel>Status</InputLabel>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as KnowledgeArticle['status'] })
                }
                className={fieldClass}
              >
                <option value="Published">Published</option>
                <option value="Review">Review</option>
                <option value="Draft">Draft</option>
                <option value="Archived">Archived</option>
              </select>
            </div>
            <div>
              <InputLabel>Visibility</InputLabel>
              <select
                value={form.visibility}
                onChange={(e) =>
                  setForm({
                    ...form,
                    visibility: e.target.value as KnowledgeArticle['visibility'],
                  })
                }
                className={fieldClass}
              >
                <option value="All Users">All Users (Public)</option>
                <option value="Agents Only">Agents Only (Internal)</option>
              </select>
            </div>
          </div>
          <div>
            <InputLabel>Summary</InputLabel>
            <input
              value={form.summary}
              onChange={(e) => setForm({ ...form, summary: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <InputLabel required>Content</InputLabel>
            <textarea
              required
              rows={8}
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <InputLabel>Tags (comma separated)</InputLabel>
            <input
              value={form.tags}
              onChange={(e) => setForm({ ...form, tags: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditorOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              {editing ? 'Save Changes' : 'Create Article'}
            </button>
          </div>
        </form>
      </Modal>

      <KbAiOrganizerModal
        open={organizerOpen}
        onClose={() => setOrganizerOpen(false)}
        onAdded={(firstId) => {
          setSelectedId(firstId);
          setMobileReaderOpen(true);
        }}
      />
    </div>
  );
}
