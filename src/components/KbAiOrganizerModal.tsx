import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Eye,
  FileText,
  FileUp,
  Pencil,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { AiIssueTier, KnowledgeArticle } from '../types';
import { AI_TIER_META, getArticleKbId, nextArticleKbId } from '../utils';
import {
  btnPrimary,
  btnSecondary,
  fieldClass,
  InlineAlert,
  InputLabel,
  LoadingButton,
  Modal,
} from './ui';

type TemplateStyle = 'auto' | 'sop' | 'troubleshooting' | 'faq' | 'help_guide';

interface ParsedTemplateDraft {
  localId: string;
  selected: boolean;
  title: string;
  category: string;
  summary: string;
  body: string;
  tagsText: string;
  status: 'Published' | 'Review' | 'Draft';
  visibility: 'All Users' | 'Agents Only';
  templateType: string;
  recommendedTier: AiIssueTier;
}

const TEMPLATE_STYLES: Array<{ id: TemplateStyle; label: string; hint: string }> = [
  { id: 'auto', label: 'Auto-Organize', hint: 'Best layout & automatic splitting' },
  { id: 'sop', label: 'Standard SOP', hint: 'Overview, prereqs, steps, escalation' },
  { id: 'troubleshooting', label: 'Troubleshooting', hint: 'Symptom, cause, quick fix, prevention' },
  { id: 'faq', label: 'FAQ Collection', hint: 'Multiple crisp Tier 1 Q&A articles' },
  { id: 'help_guide', label: 'Help Guide', hint: 'Friendly public customer guide' },
];

const ACCEPTED_EXT = '.pdf,.txt,.md,.csv,.json,.html,.htm';
const MAX_FILE_BYTES = 6 * 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function KbAiOrganizerModal({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: (firstArticleId: string) => void;
}) {
  const { state, currentAgent, saveArticle, notify, confirm, getAuthHeaders } = useWorkspace();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<'input' | 'preview'>('input');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [rawText, setRawText] = useState('');
  const [instructions, setInstructions] = useState('');
  const [templateStyle, setTemplateStyle] = useState<TemplateStyle>('auto');
  const [defaultCategory, setDefaultCategory] = useState('');
  const [defaultStatus, setDefaultStatus] = useState<'Published' | 'Review' | 'Draft'>('Draft');
  const [defaultVisibility, setDefaultVisibility] = useState<'All Users' | 'Agents Only'>('All Users');

  const [parsing, setParsing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [sourceSummary, setSourceSummary] = useState('');
  const [detectedTopic, setDetectedTopic] = useState('');
  const [drafts, setDrafts] = useState<ParsedTemplateDraft[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<'formatted' | 'edit'>('formatted');

  const existingCategories = useMemo(
    () => Array.from(new Set(state.articles.map((a) => a.category))),
    [state.articles]
  );

  // Assign preview sequential KB IDs starting right after current max KB ID
  const previewKbCodeMap = useMemo(() => {
    const baseCode = nextArticleKbId(state.articles);
    const match = baseCode.match(/(\d+)$/);
    let nextNum = match ? Number(match[1]) : 1001;
    const map = new Map<string, string>();
    drafts.forEach((d) => {
      if (d.selected) {
        map.set(d.localId, `KB-${nextNum++}`);
      }
    });
    return map;
  }, [drafts, state.articles]);

  const selectedCount = useMemo(() => drafts.filter((d) => d.selected).length, [drafts]);
  const activeDraft = drafts.find((d) => d.localId === activeDraftId) || drafts[0] || null;

  const resetAll = () => {
    setStep('input');
    setSelectedFile(null);
    setRawText('');
    setInstructions('');
    setTemplateStyle('auto');
    setDefaultCategory('');
    setErrorMsg(null);
    setSourceSummary('');
    setDetectedTopic('');
    setDrafts([]);
    setActiveDraftId(null);
    setPreviewMode('formatted');
  };

  const handleCloseRequest = async () => {
    if (parsing || adding) return;
    if (step === 'preview' && drafts.length > 0) {
      const ok = await confirm({
        title: 'Discard parsed KB templates?',
        description: `You have ${drafts.length} previewed template(s) that have not been added yet. Close anyway?`,
        confirmLabel: 'Yes, Discard',
        cancelLabel: 'No, Keep Editing',
        tone: 'danger',
      });
      if (!ok) return;
    }
    resetAll();
    onClose();
  };

  const validateAndAttachFile = (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    const extOk = /\.(pdf|txt|md|csv|json|html|htm)$/i.test(file.name);
    if (!extOk) {
      setErrorMsg('Unsupported file format. Please upload PDF, TXT, MD, CSV, JSON, or HTML.');
      return;
    }
    if (file.size === 0) {
      setErrorMsg('The selected file is empty.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setErrorMsg('File exceeds the 6 MB maximum limit.');
      return;
    }
    setSelectedFile(file);
  };

  const handleParse = async () => {
    setErrorMsg(null);
    if (!selectedFile && !rawText.trim()) {
      setErrorMsg('Please upload a file (PDF, TXT, MD, CSV, JSON, HTML) or paste text first.');
      return;
    }
    setParsing(true);
    try {
      let filePayload: { name: string; mimeType: string; base64: string } | undefined;
      if (selectedFile) {
        const base64 = await readFileAsBase64(selectedFile);
        filePayload = {
          name: selectedFile.name,
          mimeType: selectedFile.type || '',
          base64,
        };
      }

      const res = await fetch('/api/ai/kb/organize', {
        method: 'POST',
        headers: getAuthHeaders(true),
        body: JSON.stringify({
          rawText: rawText.trim() || undefined,
          file: filePayload,
          templateStyle,
          instructions: instructions.trim() || undefined,
          defaultCategory: defaultCategory.trim() || undefined,
          defaultStatus,
          defaultVisibility,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        data?: {
          sourceSummary?: string;
          detectedTopic?: string;
          articles?: Array<{
            title: string;
            category: string;
            summary: string;
            body: string;
            tags: string[];
            status: 'Published' | 'Review' | 'Draft';
            visibility: 'All Users' | 'Agents Only';
            templateType: string;
            recommendedTier: AiIssueTier;
          }>;
        };
        error?: string;
      } | null;

      if (!res.ok || !json?.data?.articles?.length) {
        setErrorMsg(json?.error || 'Could not parse and organize templates. Please try again.');
        setParsing(false);
        return;
      }

      const mapped: ParsedTemplateDraft[] = json.data.articles.map((art, idx) => ({
        localId: `tpl_${Date.now()}_${idx}`,
        selected: true,
        title: art.title,
        category: art.category,
        summary: art.summary,
        body: art.body,
        tagsText: (art.tags || []).join(', '),
        status: art.status,
        visibility: art.visibility,
        templateType: art.templateType,
        recommendedTier: art.recommendedTier,
      }));
      setSourceSummary(json.data.sourceSummary || '');
      setDetectedTopic(json.data.detectedTopic || '');
      setDrafts(mapped);
      setActiveDraftId(mapped[0]?.localId || null);
      setPreviewMode('formatted');
      setStep('preview');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error parsing document.');
    } finally {
      setParsing(false);
    }
  };

  const updateDraft = (localId: string, patch: Partial<ParsedTemplateDraft>) => {
    setDrafts((prev) => prev.map((d) => (d.localId === localId ? { ...d, ...patch } : d)));
  };

  const handleRemoveDraft = async (draft: ParsedTemplateDraft) => {
    const ok = await confirm({
      title: `Remove "${draft.title}" from preview?`,
      description: 'This draft template will be removed from this import batch.',
      confirmLabel: 'Yes, Remove',
      cancelLabel: 'No',
      tone: 'danger',
    });
    if (!ok) return;
    setDrafts((prev) => {
      const next = prev.filter((d) => d.localId !== draft.localId);
      if (activeDraftId === draft.localId) {
        setActiveDraftId(next[0]?.localId || null);
      }
      return next;
    });
  };

  const handleBackToInput = async () => {
    if (drafts.length > 0) {
      const ok = await confirm({
        title: 'Return to source input?',
        description: 'Your current parsed preview templates will be replaced if you re-parse.',
        confirmLabel: 'Yes, Go Back',
        cancelLabel: 'No',
        tone: 'primary',
      });
      if (!ok) return;
    }
    setStep('input');
  };

  const handleAddSelected = async () => {
    const toAdd = drafts.filter((d) => d.selected && d.title.trim() && d.body.trim());
    if (toAdd.length === 0) {
      setErrorMsg('Select at least one valid template with a title and content to add.');
      return;
    }
    const ok = await confirm({
      title: `Add ${toAdd.length} template article${toAdd.length === 1 ? '' : 's'} to Knowledge Base?`,
      description: `Each selected template will be saved with a sequential KB ID (${toAdd
        .slice(0, 3)
        .map((d) => previewKbCodeMap.get(d.localId))
        .filter(Boolean)
        .join(', ')}${toAdd.length > 3 ? ', …' : ''}) and queued for AI indexing.`,
      confirmLabel: 'Yes, Add to KB',
      cancelLabel: 'No',
      tone: 'primary',
    });
    if (!ok) return;

    setAdding(true);
    const created: KnowledgeArticle[] = [];
    let runningArticles = [...state.articles];
    for (const draft of toAdd) {
      const assignedCode = nextArticleKbId(runningArticles);
      const saved = saveArticle({
        kbCode: assignedCode,
        title: draft.title.trim(),
        category: draft.category.trim() || 'General',
        summary: draft.summary.trim() || draft.body.slice(0, 140),
        body: draft.body.trim(),
        tags: draft.tagsText
          .split(',')
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
        status: draft.status,
        visibility: draft.visibility,
        authorId: currentAgent.id,
      });
      created.push(saved);
      runningArticles = [saved, ...runningArticles];
    }
    setAdding(false);
    const firstId = created[0]?.id;
    const codes = created.map((c, idx) => getArticleKbId(c, idx)).join(', ');
    notify(`Added ${created.length} KB template(s): ${codes}`, 'success');
    resetAll();
    onClose();
    if (firstId) onAdded(firstId);
  };

  return (
    <Modal
      open={open}
      onClose={() => void handleCloseRequest()}
      title="KB Organizer Templates AI"
      subtitle="Upload PDFs, text, Markdown, CSV, JSON, or HTML — or paste raw notes. AI parses, organizes into KB templates, and lets you preview & edit before adding."
      maxWidth="max-w-5xl"
    >
      <div className="space-y-4">
        {errorMsg && (
          <InlineAlert tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
        )}

        {step === 'input' ? (
          <div className="space-y-4">
            {/* Drag & Drop File Upload */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                validateAndAttachFile(e.dataTransfer.files?.[0]);
              }}
              className={`rounded-xl border border-dashed p-5 text-center transition-colors ${
                dragOver
                  ? 'border-[var(--primary)] bg-[var(--primary-soft)]/40'
                  : 'border-[var(--line)] bg-[var(--bg)]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED_EXT}
                onChange={(e) => {
                  validateAndAttachFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
                className="hidden"
              />
              {selectedFile ? (
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <div className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs">
                    <FileText className="h-4 w-4 text-[var(--primary)]" />
                    <span className="font-semibold text-[var(--ink)]">{selectedFile.name}</span>
                    <span className="font-mono-num text-[var(--ink-3)]">
                      ({formatBytes(selectedFile.size)})
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedFile(null)}
                      aria-label="Remove file"
                      className="ml-1 rounded p-0.5 text-[var(--ink-3)] hover:bg-[var(--red-soft)] hover:text-[var(--red)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <FileUp className="mx-auto h-6 w-6 text-[var(--ink-3)]" />
                  <div className="text-xs font-medium text-[var(--ink)]">
                    Drag & drop a file here, or{' '}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="font-semibold text-[var(--primary-ink)] underline"
                    >
                      browse files
                    </button>
                  </div>
                  <p className="text-[11px] text-[var(--ink-3)]">
                    Supports PDF, TXT, Markdown (.md), CSV, JSON, and HTML · max 6 MB
                  </p>
                </div>
              )}
            </div>

            {/* Pasted Text Input */}
            <div>
              <InputLabel>Or Paste Raw Text, SOPs, FAQs, or Notes</InputLabel>
              <textarea
                rows={5}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Paste manuals, troubleshooting notes, email templates, or policy docs here. You can combine both a file and pasted instructions."
                className={fieldClass}
              />
            </div>

            {/* Template Style Selector */}
            <div>
              <InputLabel>KB Template Style</InputLabel>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                {TEMPLATE_STYLES.map((style) => {
                  const active = templateStyle === style.id;
                  return (
                    <button
                      key={style.id}
                      type="button"
                      onClick={() => setTemplateStyle(style.id)}
                      className={`rounded-lg border p-2.5 text-left transition-colors ${
                        active
                          ? 'border-[var(--primary)] bg-[var(--primary-soft)]/50'
                          : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-2)]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[var(--ink)]">{style.label}</div>
                      <div className="mt-0.5 text-[10px] leading-snug text-[var(--ink-3)]">
                        {style.hint}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Defaults & Extra Instructions */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <InputLabel>Default Category (optional)</InputLabel>
                <input
                  list="kb-organizer-cats"
                  value={defaultCategory}
                  onChange={(e) => setDefaultCategory(e.target.value)}
                  placeholder="Let AI detect or specify"
                  className={fieldClass}
                />
                <datalist id="kb-organizer-cats">
                  {existingCategories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div>
                <InputLabel>Default Status</InputLabel>
                <select
                  value={defaultStatus}
                  onChange={(e) => setDefaultStatus(e.target.value as typeof defaultStatus)}
                  className={fieldClass}
                >
                  <option value="Draft">Draft (review later)</option>
                  <option value="Review">Review</option>
                  <option value="Published">Published (live for AI & users)</option>
                </select>
              </div>
              <div>
                <InputLabel>Default Visibility</InputLabel>
                <select
                  value={defaultVisibility}
                  onChange={(e) => setDefaultVisibility(e.target.value as typeof defaultVisibility)}
                  className={fieldClass}
                >
                  <option value="All Users">All Users (Public)</option>
                  <option value="Agents Only">Agents Only (Internal)</option>
                </select>
              </div>
            </div>

            <div>
              <InputLabel>Extra Instructions for AI (optional)</InputLabel>
              <input
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="e.g. Split into separate articles per feature, keep steps concise for Tier 1 AI answers"
                className={fieldClass}
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] pt-3">
              <button type="button" onClick={() => void handleCloseRequest()} className={btnSecondary}>
                Cancel
              </button>
              <LoadingButton
                type="button"
                loading={parsing}
                loadingText="Parsing & Organizing…"
                onClick={() => void handleParse()}
                className={btnPrimary}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Parse & Preview Templates
              </LoadingButton>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Parse Summary Banner */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-xs">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-semibold text-[var(--ink)]">
                  <CheckCircle2 className="h-4 w-4 text-[var(--green)]" />
                  <span>
                    Parsed {drafts.length} template{drafts.length === 1 ? '' : 's'}
                    {detectedTopic ? ` · ${detectedTopic}` : ''}
                  </span>
                </div>
                {sourceSummary && (
                  <p className="mt-0.5 text-[11px] text-[var(--ink-3)]">{sourceSummary}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => void handleBackToInput()}
                className={btnSecondary}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
            </div>

            {/* Preview Split Pane */}
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
              {/* Left List of Parsed Templates */}
              <div className="space-y-1.5 lg:col-span-4">
                <div className="flex items-center justify-between px-1 text-[11px] font-semibold text-[var(--ink-3)]">
                  <span>Templates ({selectedCount} selected)</span>
                  <button
                    type="button"
                    onClick={() => {
                      const allChecked = drafts.every((d) => d.selected);
                      setDrafts((prev) => prev.map((d) => ({ ...d, selected: !allChecked })));
                    }}
                    className="text-[var(--primary-ink)] hover:underline"
                  >
                    {drafts.every((d) => d.selected) ? 'Unselect all' : 'Select all'}
                  </button>
                </div>
                <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                  {drafts.map((draft) => {
                    const isActive = activeDraft?.localId === draft.localId;
                    const kbPreview = previewKbCodeMap.get(draft.localId);
                    return (
                      <div
                        key={draft.localId}
                        onClick={() => setActiveDraftId(draft.localId)}
                        className={`cursor-pointer rounded-lg border p-3 transition-colors ${
                          isActive
                            ? 'border-[var(--primary)] bg-[var(--primary-soft)]/35'
                            : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-2)]/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <label
                            className="flex min-w-0 flex-1 items-start gap-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={draft.selected}
                              onChange={(e) =>
                                updateDraft(draft.localId, { selected: e.target.checked })
                              }
                              className="mt-0.5 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {kbPreview && (
                                  <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-[var(--ink)]">
                                    {kbPreview}
                                  </span>
                                )}
                                <span className="text-[10px] font-medium text-[var(--ink-3)]">
                                  {draft.templateType}
                                </span>
                              </div>
                              <div className="mt-1 line-clamp-2 text-xs font-semibold text-[var(--ink)]">
                                {draft.title || 'Untitled template'}
                              </div>
                              <div className="mt-1 text-[10px] text-[var(--ink-3)]">
                                {draft.category} · {draft.visibility}
                              </div>
                            </div>
                          </label>
                          <button
                            type="button"
                            aria-label="Remove template"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleRemoveDraft(draft);
                            }}
                            className="shrink-0 rounded p-1 text-[var(--ink-3)] hover:bg-[var(--red-soft)] hover:text-[var(--red)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right Preview & Editor */}
              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 lg:col-span-8">
                {activeDraft ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono-num text-[11px] font-semibold text-[var(--ink)]">
                          {previewKbCodeMap.get(activeDraft.localId) || 'Excluded'}
                        </span>
                        <span
                          className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                          style={{
                            backgroundColor: AI_TIER_META[activeDraft.recommendedTier].bg,
                            color: AI_TIER_META[activeDraft.recommendedTier].color,
                          }}
                        >
                          {AI_TIER_META[activeDraft.recommendedTier].short} Ready
                        </span>
                      </div>
                      <div className="flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setPreviewMode('formatted')}
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                            previewMode === 'formatted'
                              ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                              : 'text-[var(--ink-3)]'
                          }`}
                        >
                          <Eye className="h-3 w-3" />
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewMode('edit')}
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                            previewMode === 'edit'
                              ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                              : 'text-[var(--ink-3)]'
                          }`}
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                      </div>
                    </div>

                    {previewMode === 'formatted' ? (
                      <div className="max-h-[360px] space-y-3 overflow-y-auto pr-1">
                        <div>
                          <div className="text-[11px] font-medium text-[var(--primary-ink)]">
                            {activeDraft.category} · {activeDraft.status} · {activeDraft.visibility}
                          </div>
                          <h4 className="mt-0.5 text-lg font-bold tracking-tight text-[var(--ink)]">
                            {activeDraft.title}
                          </h4>
                          {activeDraft.summary && (
                            <p className="mt-1 text-xs font-medium text-[var(--ink-2)]">
                              {activeDraft.summary}
                            </p>
                          )}
                        </div>
                        <div className="whitespace-pre-wrap border-t border-[var(--line)] pt-3 text-xs leading-6 text-[var(--ink)]">
                          {activeDraft.body}
                        </div>
                        {activeDraft.tagsText.trim() && (
                          <div className="flex flex-wrap gap-1.5 border-t border-[var(--line)] pt-2.5">
                            {activeDraft.tagsText
                              .split(',')
                              .map((t) => t.trim())
                              .filter(Boolean)
                              .map((tag) => (
                                <span
                                  key={tag}
                                  className="rounded bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-2)]"
                                >
                                  #{tag}
                                </span>
                              ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="max-h-[360px] space-y-2.5 overflow-y-auto pr-1">
                        <div>
                          <InputLabel required>Title</InputLabel>
                          <input
                            value={activeDraft.title}
                            onChange={(e) =>
                              updateDraft(activeDraft.localId, { title: e.target.value })
                            }
                            className={fieldClass}
                          />
                        </div>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                          <div>
                            <InputLabel>Category</InputLabel>
                            <input
                              value={activeDraft.category}
                              onChange={(e) =>
                                updateDraft(activeDraft.localId, { category: e.target.value })
                              }
                              className={fieldClass}
                            />
                          </div>
                          <div>
                            <InputLabel>Status</InputLabel>
                            <select
                              value={activeDraft.status}
                              onChange={(e) =>
                                updateDraft(activeDraft.localId, {
                                  status: e.target.value as ParsedTemplateDraft['status'],
                                })
                              }
                              className={fieldClass}
                            >
                              <option value="Draft">Draft</option>
                              <option value="Review">Review</option>
                              <option value="Published">Published</option>
                            </select>
                          </div>
                          <div>
                            <InputLabel>Visibility</InputLabel>
                            <select
                              value={activeDraft.visibility}
                              onChange={(e) =>
                                updateDraft(activeDraft.localId, {
                                  visibility: e.target.value as ParsedTemplateDraft['visibility'],
                                })
                              }
                              className={fieldClass}
                            >
                              <option value="All Users">All Users</option>
                              <option value="Agents Only">Agents Only</option>
                            </select>
                          </div>
                        </div>
                        <div>
                          <InputLabel>Summary</InputLabel>
                          <input
                            value={activeDraft.summary}
                            onChange={(e) =>
                              updateDraft(activeDraft.localId, { summary: e.target.value })
                            }
                            className={fieldClass}
                          />
                        </div>
                        <div>
                          <InputLabel required>Content</InputLabel>
                          <textarea
                            rows={7}
                            value={activeDraft.body}
                            onChange={(e) =>
                              updateDraft(activeDraft.localId, { body: e.target.value })
                            }
                            className={fieldClass}
                          />
                        </div>
                        <div>
                          <InputLabel>Tags (comma separated)</InputLabel>
                          <input
                            value={activeDraft.tagsText}
                            onChange={(e) =>
                              updateDraft(activeDraft.localId, { tagsText: e.target.value })
                            }
                            className={fieldClass}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex h-48 flex-col items-center justify-center text-xs text-[var(--ink-3)]">
                    <BookOpen className="mb-2 h-5 w-5 opacity-50" />
                    No templates left in preview. Go back to re-parse.
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] pt-3">
              <button
                type="button"
                onClick={() => void handleCloseRequest()}
                className={btnSecondary}
              >
                Cancel
              </button>
              <LoadingButton
                type="button"
                loading={adding}
                loadingText="Adding…"
                disabled={selectedCount === 0}
                onClick={() => void handleAddSelected()}
                className={btnPrimary}
              >
                <Check className="h-3.5 w-3.5" />
                Add Selected to KB ({selectedCount})
              </LoadingButton>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
