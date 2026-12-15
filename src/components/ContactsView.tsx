import React, { useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Phone, Plus, Search, Trash2, Upload } from 'lucide-react';
import {
  exportRowsToCsv,
  getTodayISO,
  inferContactCategory,
  parseCsvLine,
} from '../data/lisaContacts';
import {
  createContact,
  deleteContact,
  importCustomContacts,
  updateContact,
  type ContactPayload,
} from '../lib/aegisStore';
import {
  FIELD_LIMITS,
  type ContactCategory,
  type ContactRecord,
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

interface ContactsViewProps {
  uid: string;
  contacts: ContactRecord[];
  loading: boolean;
  importingLisa: boolean;
  createTrigger: number;
  onImportLisa: () => void;
}

const CATEGORIES: Array<'All' | ContactCategory> = [
  'All',
  'Engineer',
  'Vendor',
  'Support',
  'Consultant',
];

function emptyContactForm(): ContactPayload {
  return {
    name: '',
    phone: '',
    contactFor: '',
    category: 'Engineer',
    availability: 'Standard Hours',
  };
}

export function ContactsView({
  uid,
  contacts,
  loading,
  importingLisa,
  createTrigger,
  onImportLisa,
}: ContactsViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | ContactCategory>('All');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<ContactRecord | null>(null);
  const [form, setForm] = useState<ContactPayload>(emptyContactForm);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [importNotice, setImportNotice] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (createTrigger > 0) {
      setEditing(null);
      setForm(emptyContactForm());
      setErrorMsg('');
      setConfirmDeleteId(null);
      setDrawerOpen(true);
    }
  }, [createTrigger]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (categoryFilter !== 'All' && c.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.contactFor.toLowerCase().includes(q) ||
        c.availability.toLowerCase().includes(q)
      );
    });
  }, [contacts, search, categoryFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyContactForm());
    setErrorMsg('');
    setConfirmDeleteId(null);
    setDrawerOpen(true);
  };

  const openEdit = (contact: ContactRecord) => {
    setEditing(contact);
    setForm({
      name: contact.name,
      phone: contact.phone,
      contactFor: contact.contactFor,
      category: contact.category,
      availability: contact.availability,
    });
    setErrorMsg('');
    setConfirmDeleteId(null);
    setDrawerOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!form.name.trim() || !form.phone.trim() || !form.contactFor.trim()) {
      setErrorMsg('Name, phone number, and contact purpose are required.');
      return;
    }
    if (form.phone.replace(/[^0-9]/g, '').length < 5) {
      setErrorMsg('Please enter a valid phone number (at least 5 digits).');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await updateContact(editing.id, form);
      } else {
        await createContact(uid, form);
      }
      setDrawerOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save contact.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setSaving(true);
    try {
      await deleteContact(id);
      setDrawerOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyPhone = (e: React.MouseEvent, id: string, phone: string) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(phone);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportNotice('');
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) {
        setImportNotice('CSV must contain a header row and at least one contact row.');
        return;
      }
      const existingPhones = new Set(contacts.map((c) => c.phone.replace(/\s+/g, '')));
      const parsedRows: ContactPayload[] = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = parseCsvLine(lines[i]);
        const name = cols[0] || '';
        const phone = (cols[1] || '').replace(/\s+/g, '');
        const contactFor = cols[2] || 'General Support';
        if (!name || phone.length < 5 || existingPhones.has(phone)) continue;
        existingPhones.add(phone);
        parsedRows.push({
          name,
          phone,
          contactFor,
          category: inferContactCategory(contactFor),
          availability: cols[3] || 'Standard Hours',
        });
      }
      const added = await importCustomContacts(uid, parsedRows);
      setImportNotice(
        added > 0
          ? `Imported ${added} new contact${added === 1 ? '' : 's'} from ${file.name}.`
          : 'No new unique contacts found in the uploaded CSV.'
      );
    } catch {
      setImportNotice('Could not read the selected CSV file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleExport = () => {
    exportRowsToCsv(
      `cns-aegis-contacts-${getTodayISO()}.csv`,
      ['Name', 'Number', 'Contact for', 'Category', 'Availability'],
      filtered.map((c) => [c.name, c.phone, c.contactFor, c.category, c.availability])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-[#004AAD] mb-1">Contact Detail Sheet</p>
          <h1 className="text-2xl font-semibold text-slate-950 tracking-tight">
            Engineers & Local Vendors Directory
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleCsvUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={onImportLisa}
            disabled={importingLisa}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-[#B85D00] text-[#B85D00] bg-white hover:bg-[#FFF7ED] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {importingLisa ? 'Importing...' : 'Load LISA Sheet (18)'}
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            Import CSV
          </button>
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
            Add Contact
          </button>
        </div>
      </div>

      {importNotice && (
        <div className="border border-slate-200 bg-[#EBF2FC] px-4 py-3 text-xs text-[#003885] flex items-center justify-between gap-4">
          <span>{importNotice}</span>
          <button
            type="button"
            onClick={() => setImportNotice('')}
            className="text-xs font-medium underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filter & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200">
          {CATEGORIES.map((cat) => {
            const count =
              cat === 'All'
                ? contacts.length
                : contacts.filter((c) => c.category === cat).length;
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
                {cat}{' '}
                <span className="font-mono tabular-nums ml-1 text-slate-400">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, printer, CCTV, UPS..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 focus:border-[#004AAD] focus:outline-none"
          />
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <TableSkeleton rows={8} />
      ) : filtered.length === 0 ? (
        <EmptySheetState
          title={
            contacts.length === 0
              ? 'Your Contact Detail Sheet is empty'
              : 'No contacts match your filter'
          }
          description={
            contacts.length === 0
              ? 'Load all 18 engineers and local vendors from your attached LISA_Tracker CSV with one click, or add a contact manually.'
              : 'Try searching by another specialty or switching category.'
          }
          actionLabel="Load Attached LISA Contacts (18)"
          onAction={onImportLisa}
          secondaryLabel="Add Manual Contact"
          onSecondaryAction={openCreate}
        />
      ) : (
        <div className="border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4 whitespace-nowrap">Name</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Phone Number</th>
                <th className="py-2.5 px-4">Contact For / Scope</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Category</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Availability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.map((contact) => (
                <tr
                  key={contact.id}
                  onClick={() => openEdit(contact)}
                  className="hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <td className="py-3 px-4 font-medium text-slate-950 whitespace-nowrap">
                    {contact.name}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <a
                        href={`tel:${contact.phone}`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1.5 font-mono text-xs text-[#004AAD] hover:underline tabular-nums"
                      >
                        <Phone className="w-3 h-3" />
                        {contact.phone}
                      </a>
                      <button
                        type="button"
                        onClick={(e) => handleCopyPhone(e, contact.id, contact.phone)}
                        aria-label={`Copy phone number for ${contact.name}`}
                        className="p-1 text-slate-400 hover:text-slate-900 transition-colors cursor-pointer"
                      >
                        {copiedId === contact.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-slate-700 text-xs max-w-md leading-relaxed">
                    {contact.contactFor}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                    <span
                      className={
                        contact.category === 'Engineer'
                          ? 'text-[#004AAD]'
                          : contact.category === 'Support'
                          ? 'text-[#B85D00]'
                          : 'text-slate-700'
                      }
                    >
                      {contact.category}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-500 text-right whitespace-nowrap">
                    {contact.availability || 'Standard Hours'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* SlideOver Create / Edit */}
      <SlideOver
        open={drawerOpen}
        title={editing ? editing.name : 'Add Contact'}
        subtitle={
          editing
            ? `${editing.category} · ${editing.phone}`
            : 'Store an internal engineer, local vendor, or hospital consultant.'
        }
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
                  Delete Contact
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
                form="contact-form"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium bg-[#004AAD] text-white hover:bg-[#003885] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving...' : editing ? 'Save Contact' : 'Create Contact'}
              </button>
            </div>
          </div>
        }
      >
        <form id="contact-form" onSubmit={handleSave} className="space-y-5">
          {confirmDeleteId && (
            <ConfirmInline
              message="Remove this contact from the directory?"
              onCancel={() => setConfirmDeleteId(null)}
              onConfirm={() => handleDelete(confirmDeleteId)}
            />
          )}
          {errorMsg && (
            <div className="border border-[#FE9A00] bg-[#FFF7E6] px-4 py-3 text-xs text-[#92400E]">
              {errorMsg}
            </div>
          )}

          <Field label="Name / Vendor Title" required>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.contact.name}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputClass}
              placeholder="e.g. Epson engineer (Mohmad)"
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Phone Number" required>
              <input
                type="tel"
                required
                maxLength={FIELD_LIMITS.contact.phone}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className={`${inputClass} font-mono`}
                placeholder="8407911786"
              />
            </Field>
            <Field label="Category" required>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm({ ...form, category: e.target.value as ContactCategory })
                }
                className={selectClass}
              >
                <option value="Engineer">Engineer</option>
                <option value="Vendor">Vendor</option>
                <option value="Support">Support</option>
                <option value="Consultant">Consultant</option>
              </select>
            </Field>
          </div>

          <Field label="Contact For (Role / Specialty)" required>
            <textarea
              required
              rows={3}
              maxLength={FIELD_LIMITS.contact.contactFor}
              value={form.contactFor}
              onChange={(e) => setForm({ ...form, contactFor: e.target.value })}
              className={inputClass}
              placeholder="e.g. Hardware / CCTV supplier - call if Islam is not available"
            />
          </Field>

          <Field label="Availability Schedule">
            <input
              type="text"
              maxLength={FIELD_LIMITS.contact.availability}
              value={form.availability}
              onChange={(e) => setForm({ ...form, availability: e.target.value })}
              className={inputClass}
              placeholder="e.g. Standard Hours, After 10pm / Sunday / Public Holidays"
            />
          </Field>
        </form>
      </SlideOver>
    </div>
  );
}
