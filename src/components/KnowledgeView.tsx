import React, { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { exportRowsToCsv, getTodayISO } from '../data/lisaContacts';
import {
  createKnowledgeArticle,
  deleteKnowledgeArticle,
  updateKnowledgeArticle,
  type KnowledgePayload,
} from '../lib/aegisStore';
import {
  FIELD_LIMITS,
  type KnowledgeArticleRecord,
  type KnowledgeCategory,
} from '../types/aegis';
import {
  ConfirmInline,
  EmptySheetState,
  Field,
  inputClass,
  selectClass,
  SlideOver,
  TableSkeleton,
} from './SwissPrimitives';

interface KnowledgeViewProps {
  uid: string;
  userName: string;
  articles: KnowledgeArticleRecord[];
  loading: boolean;
  createTrigger: number;
}

const CATEGORIES: Array<'All' | KnowledgeCategory> = [
  'All',
  'Hardware & Printers',
  'Network & Security',
  'Power & Cooling',
  'Client Onboarding',
  'Ticket Escalation',
  'General SOP',
];

function emptyArticleForm(authorName: string): KnowledgePayload {
  return {
    title: '',
    category: 'General SOP',
    audience: 'Field Engineers',
    summary: '',
    content: '',
    updatedBy: authorName || 'CNS Edges AEGIS Admin',
  };
}

export function KnowledgeView({
  uid,
  userName,
  articles,
  loading,
  createTrigger,
}: KnowledgeViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | KnowledgeCategory>('All');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<KnowledgeArticleRecord | null>(null);
  const [form, setForm] = useState<KnowledgePayload>(() => emptyArticleForm(userName));
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  React.useEffect(() => {
    if (createTrigger > 0) {
      setEditing(null);
      setForm(emptyArticleForm(userName));
      setErrorMsg('');
      setConfirmDeleteId(null);
      setDrawerOpen(true);
    }
  }, [createTrigger, userName]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return articles.filter((a) => {
      if (categoryFilter !== 'All' && a.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.content.toLowerCase().includes(q) ||
        a.audience.toLowerCase().includes(q)
      );
    });
  }, [articles, search, categoryFilter]);

  const activeArticle =
    filtered.find((a) => a.id === selectedId) || filtered[0] || null;

  const openCreate = () => {
    setEditing(null);
    setForm(emptyArticleForm(userName));
    setErrorMsg('');
    setConfirmDeleteId(null);
    setDrawerOpen(true);
  };

  const openEdit = (article: KnowledgeArticleRecord) => {
    setEditing(article);
    setForm({
      title: article.title,
      category: article.category,
      audience: article.audience,
      summary: article.summary,
      content: article.content,
      updatedBy: article.updatedBy || userName,
    });
    setErrorMsg('');
    setConfirmDeleteId(null);
    setDrawerOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!form.title.trim() || !form.summary.trim() || !form.content.trim()) {
      setErrorMsg('Title, summary, and process content are required.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await updateKnowledgeArticle(editing.id, form);
      } else {
        const newId = await createKnowledgeArticle(uid, form);
        setSelectedId(newId);
      }
      setDrawerOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save training guide.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setSaving(true);
    try {
      await deleteKnowledgeArticle(id);
      if (selectedId === id) setSelectedId(null);
      setDrawerOpen(false);
      setConfirmDeleteId(null);
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    exportRowsToCsv(
      `cns-aegis-process-knowledge-${getTodayISO()}.csv`,
      ['Title', 'Category', 'Audience', 'Summary', 'Instructions', 'Updated By'],
      filtered.map((a) => [
        a.title,
        a.category,
        a.audience,
        a.summary,
        a.content,
        a.updatedBy,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-[#004AAD] mb-1">Process Knowledge Sheet</p>
          <h1 className="text-2xl font-semibold text-slate-950 tracking-tight">
            Team Training & Standard Operating Procedures
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#004AAD] text-white hover:bg-[#003885] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Process Guide
          </button>
        </div>
      </div>

      {/* Filter & Search */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200">
          {CATEGORIES.map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white text-[#004AAD] shadow-xs'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        <div className="relative w-full xl:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search SOPs & training..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 focus:border-[#004AAD] focus:outline-none"
          />
        </div>
      </div>

      {/* Editorial 2-Pane Knowledge Reader */}
      {loading ? (
        <TableSkeleton rows={5} />
      ) : filtered.length === 0 ? (
        <EmptySheetState
          title={
            articles.length === 0
              ? 'No process guides documented yet'
              : 'No matching training guides'
          }
          description={
            articles.length === 0
              ? 'Capture escalation protocols, printer/CCTV repair checklists, and onboarding manuals for your CNS Edges AEGIS team.'
              : 'Try clearing the search query or selecting All categories.'
          }
          actionLabel="Create First SOP"
          onAction={openCreate}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 border border-slate-200 bg-white">
          {/* Index List */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 divide-y divide-slate-100">
            {filtered.map((article, idx) => {
              const isSelected = activeArticle?.id === article.id;
              return (
                <button
                  key={article.id}
                  type="button"
                  onClick={() => setSelectedId(article.id)}
                  className={`w-full text-left px-5 py-4 transition-colors cursor-pointer block ${
                    isSelected ? 'bg-[#EBF2FC]' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2 text-xs text-slate-500">
                    <span className={isSelected ? 'text-[#004AAD] font-medium' : ''}>
                      {String(idx + 1).padStart(2, '0')}. {article.category}
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-semibold text-slate-950">
                    {article.title}
                  </div>
                  <p className="mt-1 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                    {article.summary}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Document Reader */}
          <div className="lg:col-span-8 p-6 lg:p-8">
            {activeArticle && (
              <div>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200">
                  <div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                      <span className="text-[#004AAD] font-medium">{activeArticle.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>Audience: {activeArticle.audience}</span>
                      <span aria-hidden="true">·</span>
                      <span>Author: {activeArticle.updatedBy}</span>
                    </div>
                    <h2 className="mt-2 text-xl font-semibold text-slate-950 tracking-tight">
                      {activeArticle.title}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEdit(activeArticle)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:border-[#004AAD] hover:text-[#004AAD] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit Guide
                  </button>
                </div>

                <p className="mt-5 text-sm font-medium text-slate-800 leading-relaxed max-w-3xl">
                  {activeArticle.summary}
                </p>

                <div className="mt-6 pt-6 border-t border-slate-100 text-sm text-slate-700 leading-7 whitespace-pre-wrap max-w-3xl">
                  {activeArticle.content}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SlideOver Editor */}
      <SlideOver
        open={drawerOpen}
        title={editing ? 'Edit Process Guide' : 'New Process Knowledge Guide'}
        subtitle="Standard operating procedures and team training instructions."
        widthClass="max-w-2xl"
        onClose={() => setDrawerOpen(false)}
        footer={
          <div className="w-full flex items-center justify-between gap-3">
            <div>
              {editing && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(editing.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#B85D00] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Guide
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="knowledge-form"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium bg-[#004AAD] text-white hover:bg-[#003885] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving...' : editing ? 'Save Changes' : 'Publish Guide'}
              </button>
            </div>
          </div>
        }
      >
        <form id="knowledge-form" onSubmit={handleSave} className="space-y-5">
          {confirmDeleteId && (
            <ConfirmInline
              message="Delete this training guide permanently?"
              onCancel={() => setConfirmDeleteId(null)}
              onConfirm={() => handleDelete(confirmDeleteId)}
            />
          )}
          {errorMsg && (
            <div className="border border-[#FE9A00] bg-[#FFF7E6] px-4 py-3 text-xs text-[#92400E]">
              {errorMsg}
            </div>
          )}

          <Field label="Document Title" required>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.knowledge.title}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className={inputClass}
              placeholder="e.g. Epson & Canon Printer Escalation Checklist"
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Category" required>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm({ ...form, category: e.target.value as KnowledgeCategory })
                }
                className={selectClass}
              >
                {CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Target Audience" required>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.knowledge.audience}
                value={form.audience}
                onChange={(e) => setForm({ ...form, audience: e.target.value })}
                className={inputClass}
                placeholder="e.g. Field Engineers, Support Desk"
              />
            </Field>
          </div>

          <Field label="Summary" required>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.knowledge.summary}
              value={form.summary}
              onChange={(e) => setForm({ ...form, summary: e.target.value })}
              className={inputClass}
              placeholder="One-line purpose of this training document"
            />
          </Field>

          <Field label="Step-by-Step Procedure / Training Notes" required>
            <textarea
              required
              rows={10}
              maxLength={FIELD_LIMITS.knowledge.content}
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              className={inputClass}
              placeholder="Write numbered instructions, escalation contacts, and verification steps..."
            />
          </Field>

          <Field label="Updated By" required>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.knowledge.updatedBy}
              value={form.updatedBy}
              onChange={(e) => setForm({ ...form, updatedBy: e.target.value })}
              className={inputClass}
            />
          </Field>
        </form>
      </SlideOver>
    </div>
  );
}
