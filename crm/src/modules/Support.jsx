import { useMemo, useState, useSyncExternalStore } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import AnimatedNumber from '../components/AnimatedNumber.jsx';
import { CustomerAvatar } from '../components/CustomerAvatar.jsx';
import { CustomerPicker } from '../components/CustomerPicker.jsx';
import { DataTable } from '../components/DataTable.jsx';
import EChart from '../components/EChart.jsx';
import { Modal } from '../components/Modal.jsx';
import { SearchFilterBar } from '../components/SearchFilterBar.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { fmtDateTime, lower } from '../components/format.js';
import { useAction } from '../components/useAction.jsx';
import { useStore } from '../services/useStore.js';
import { store } from '../services/store.js';
import { mergeWebMessages, updateWebMessage, useWebSync } from '../services/webSync.js';
import { createTicket, newIdempotencyKey, transitionTicket } from '../services/crmActions.js';
import { appNow } from '../services/clock.js';
import { computeSupport, TICKET_CATEGORIES, ticketCategory, ticketSla } from '../domain/analytics.js';
import { SLA_POLICY } from '../domain/constants.js';
import { can, ROLE_LIST, ROLES, screenAccess } from '../domain/roles.js';
import { maskEmail } from '../domain/rules.js';
import { STATUS } from '../domain/schema.js';

const PRIORITY_LABELS = { urgent: 'Acil', high: 'Yüksek', normal: 'Normal', low: 'Düşük' };
const PRIORITIES = Object.keys(PRIORITY_LABELS);
const STATUS_LABELS = { open: 'Açık', in_progress: 'İşlemde', resolved: 'Çözüldü', closed: 'Kapalı' };
const NEXT = { open: ['in_progress', 'İşleme Al'], in_progress: ['resolved', 'Çözüldü'], resolved: ['closed', 'Kapat'] };
const one = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
const percent = (v) => (v === null ? '—' : `%${one.format(v * 100)}`);
const hours = (v) => (v === null ? '—' : `${one.format(v)} sa`);
const CARD = 'min-w-0 gap-4 p-4 shadow-xs sm:p-5';
const SOURCES = [['', 'Tümü'], ['web', 'Yalnızca Web']];
const ASSIGNEES = ROLE_LIST.filter((r) => r !== ROLES.MARKETING);
const UPDATE_ERRORS = {
  unauthorized: 'Sunucu oturumu kapanmış. Çıkış yapıp yeniden giriş yapın.',
  forbidden: 'Bu rolün web mesajını güncelleme yetkisi yok.',
  invalid_transition: 'Mesajın durumu sunucuda değişmiş. Listeyi yenileyip yeniden deneyin.',
  not_found: 'Mesaj sunucuda bulunamadı.',
};
const SLA_COLUMNS = [
  { key: 'priority', label: 'Öncelik' },
  { key: 'response', label: 'İlk yanıt', align: 'right' },
  { key: 'resolution', label: 'Çözüm', align: 'right' },
];
const SLA_ROWS = PRIORITIES.map((p) => ({
  id: p, priority: PRIORITY_LABELS[p], response: `${SLA_POLICY[p].response} sa`, resolution: `${SLA_POLICY[p].resolution} sa`,
}));

/** Canvas CSS değişkeni okuyamaz; seri renkleri temaya göre burada seçilir. */
const subscribeTheme = (notify) => {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributeFilter: ['data-odak-theme'] });
  return () => observer.disconnect();
};
const useDark = () => useSyncExternalStore(subscribeTheme, () => document.documentElement.dataset.odakTheme === 'dark');
const OPEN_COLOR = '#ee5406';
const DONE_COLORS = ['#1f5a48', '#34b388'];

/** Yığılmış yatay bar: açık + çözülen = kategori toplamı. Seçim varken diğer satırlar soluklaşır. */
function categoryOption(categories, selected, dark) {
  const bar = (name, color, pick) => ({
    name, type: 'bar', stack: 'total', barWidth: 18, cursor: 'pointer',
    data: categories.map((c) => ({ value: pick(c), itemStyle: { color, opacity: selected && selected !== c.name ? 0.3 : 1 } })),
  });
  return {
    grid: { left: 4, right: 36, top: 4, bottom: 4 },
    xAxis: { type: 'value', show: false },
    yAxis: {
      type: 'category', inverse: true, triggerEvent: true, data: categories.map((c) => c.name),
      axisLine: { show: false },
      axisLabel: { color: dark ? '#f4f7fb' : '#18222f', fontSize: 12, fontWeight: 600 },
    },
    tooltip: { trigger: 'axis', confine: true, axisPointer: { type: 'shadow' } },
    series: [
      bar('Açık / İşlemde', OPEN_COLOR, (c) => c.open),
      {
        ...bar('Çözüldü / Kapalı', DONE_COLORS[dark ? 1 : 0], (c) => c.count - c.open),
        label: {
          show: true, position: 'right', color: dark ? '#f4f7fb' : '#18222f', fontWeight: 700,
          formatter: ({ dataIndex }) => String(categories[dataIndex].count),
        },
      },
    ],
  };
}

function CategoryCard({ categories, selected, onSelect }) {
  const dark = useDark();
  const option = useMemo(() => categoryOption(categories, selected, dark), [categories, selected, dark]);
  const toggle = (name) => onSelect(selected === name ? '' : name);
  return (
    <Card className={CARD}>
      <div>
        <h2>Kategori dağılımı</h2>
        <p className="text-xs text-muted-foreground">Kategoriye tıklayınca kayıtlar süzülür; tekrar tıklayınca süzme kalkar.</p>
      </div>
      <EChart option={option} height={230} label="Kategoriye göre açık ve çözülen destek kayıtları"
        onChartClick={(p) => toggle(p.componentType === 'yAxis' ? p.value : p.name)} />
      <ul className="ok-legend">
        <li><i style={{ background: OPEN_COLOR }} aria-hidden="true" />Açık / İşlemde</li>
        <li><i style={{ background: DONE_COLORS[dark ? 1 : 0] }} aria-hidden="true" />Çözüldü / Kapalı</li>
      </ul>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kategoriye göre süz">
        {categories.map((c) => (
          <button key={c.name} type="button" aria-pressed={selected === c.name} onClick={() => toggle(c.name)}
            className="rounded-full border border-border px-2.5 py-1 text-xs tabular-nums hover:border-foreground/30 aria-pressed:border-foreground aria-pressed:bg-foreground/8 aria-pressed:font-bold">
            {c.name} · {percent(c.share)} · {c.open} açık
          </button>
        ))}
      </div>
      <p className="mt-auto text-xs text-muted-foreground">Kategori konu ön ekinden türetilir. Destek kaydında kat bilgisi tutulmaz.</p>
    </Card>
  );
}

function Metric({ label, value, hint }) {
  return (
    <div className="grid min-w-0 content-start gap-1">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-bold leading-8 tracking-tight tabular-nums">{value}</dd>
      <dd className="text-xs leading-4 text-muted-foreground">{hint}</dd>
    </div>
  );
}

function TicketForm({ role, onDone, onCancel }) {
  const { Customers } = useStore();
  const { run, notice, clear } = useAction(role);
  const [key] = useState(newIdempotencyKey);
  const [form, setForm] = useState({ customerId: '', category: TICKET_CATEGORIES[0].name, detail: '', priority: 'normal' });
  const set = (patch) => { clear(); setForm({ ...form, ...patch }); };

  const submit = (e) => {
    e.preventDefault();
    const { prefix } = TICKET_CATEGORIES.find((c) => c.name === form.category);
    const detail = form.detail.trim();
    const subject = detail && prefix ? `${prefix}: ${detail}` : detail;
    const response = run(createTicket, { customerId: form.customerId, subject, priority: form.priority }, 'Talep açıldı', key);
    if (response.ok) onDone(`Talep açıldı: ${response.data.ticketId}`);
  };

  return (
    <form className="ok-form" onSubmit={submit}>
      <CustomerPicker customers={Customers} value={form.customerId} onChange={(customerId) => set({ customerId })} />
      <div className="ok-field-pair">
        <label className="ok-field">Kategori
          <select value={form.category} onChange={(e) => set({ category: e.target.value })}>
            {TICKET_CATEGORIES.map((c) => <option key={c.name}>{c.name}</option>)}
          </select>
        </label>
        <label className="ok-field">Öncelik
          <select value={form.priority} onChange={(e) => set({ priority: e.target.value })}>
            {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}
          </select>
        </label>
      </div>
      <label className="ok-field">Konu<input required value={form.detail} onChange={(e) => set({ detail: e.target.value })} placeholder="Örn. sessiz katta konuşma" /></label>
      <p className="ok-muted">Konuya kişisel veri yazmayın.</p>
      {notice}
      <div className="ok-actions">
        <Button type="submit" disabled={!form.customerId}>Talebi kaydet</Button>
        <Button variant="outline" onClick={onCancel}>Vazgeç</Button>
      </div>
    </form>
  );
}

/** Web mesajının tam metni, sorumlu kişisi, çözüm notu ve durum geçişi. */
function WebMessageDetail({ ticket, name, role, editable, busy, feedback, onSave }) {
  const [assignee, setAssignee] = useState(ticket.assignee ?? '');
  const [note, setNote] = useState(ticket.resolutionNote ?? '');
  const next = NEXT[ticket.status];
  const email = ticket.contactEmail ?? '';
  const submit = (e) => {
    e.preventDefault();
    const status = e.nativeEvent.submitter?.value || ticket.status;
    onSave(ticket, { status, assignee, resolutionNote: note.trim() });
  };
  return (
    <form className="ok-form" onSubmit={submit}>
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span className="ok-badge is-info">Web · Gerçek</span>
        <span>{ticket.ticketId} · {fmtDateTime(ticket.openedAt)}</span>
      </p>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-muted-foreground">Gönderen</dt><dd className="break-words font-bold">{name ?? '—'}</dd></div>
        <div><dt className="text-xs text-muted-foreground">E-posta</dt><dd className="break-all">{email ? (can(role, 'viewUnmaskedPii') || email.includes('*') ? email : maskEmail(email)) : 'Kayıtlı değil'}</dd></div>
        <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Konu</dt><dd className="break-words">{ticket.subject}</dd></div>
        <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Mesaj</dt><dd className="ok-note ok-note-text">{ticket.message ?? 'Mesaj metni kişisel veri silme işlemiyle kaldırıldı.'}</dd></div>
      </dl>
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" aria-label="Durum akışı">
        {STATUS.ticket.map((s, i) => (
          <li key={s} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden="true">→</span>}
            <span aria-current={s === ticket.status ? 'step' : undefined} className={s === ticket.status ? 'ok-badge is-info' : 'text-muted-foreground'}>{STATUS_LABELS[s]}</span>
          </li>
        ))}
      </ol>
      <label className="ok-field">Sorumlu
        <select value={assignee} disabled={!editable} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">Atanmadı</option>
          {ASSIGNEES.map((a) => <option key={a}>{a}</option>)}
          {assignee && !ASSIGNEES.includes(assignee) && <option>{assignee}</option>}
        </select>
      </label>
      <label className="ok-field">Çözüm notu
        <textarea rows={3} maxLength={1000} value={note} readOnly={!editable} onChange={(e) => setNote(e.target.value)} />
      </label>
      {!editable && <p className="ok-muted">Bu rol mesajı yalnızca görüntüleyebilir.</p>}
      {feedback && <p className={feedback.ok ? 'ok-note is-success' : 'ok-note'} role={feedback.ok ? 'status' : 'alert'}>{feedback.text}</p>}
      {editable && (
        <div className="ok-actions">
          {next && <Button type="submit" value={next[0]} disabled={busy}>{next[1]}</Button>}
          <Button type="submit" value="" variant="outline" disabled={busy}>{busy ? 'Kaydediliyor…' : 'Notu ve sorumluyu kaydet'}</Button>
        </div>
      )}
    </form>
  );
}

export default function Support({ role, onNavigate }) {
  const data = useStore();
  const { run, notice } = useAction(role);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [category, setCategory] = useState('');
  const [onlyBreached, setOnlyBreached] = useState(false);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState('');
  const [source, setSource] = useState('');
  const [openId, setOpenId] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const web = useWebSync(store);
  const canCreate = can(role, 'manageSupport') || can(role, 'writeOperations');
  const canResolve = can(role, 'manageSupport');
  const now = appNow();
  const stats = useMemo(() => computeSupport(data, appNow()), [data]);
  const names = useMemo(() => new Map(data.Customers.map((c) => [c.customerId, c.fullName])), [data.Customers]);

  const q = lower(query);
  const opened = openId ? data.Tickets.find((t) => t.ticketId === openId) : null;
  const webCount = data.Tickets.filter((t) => t.webMessageId).length;

  /** Web mesajı önce sunucuya yazılır; yerel kayıt ve denetim izi sunucu kabul edince güncellenir. */
  const saveWebMessage = async (ticket, change) => {
    setBusy(true);
    setFeedback(null);
    setMessage('');
    const result = await updateWebMessage(ticket.webMessageId, change);
    if (result.ok) {
      if (change.status !== ticket.status) run(transitionTicket, { ticketId: ticket.ticketId, status: change.status }, `${ticket.ticketId}: ${STATUS_LABELS[change.status]}`);
      const { patch } = mergeWebMessages(store.getState(), [result.message]);
      if (Object.keys(patch).length) store.commit(patch);
      setFeedback({ ok: true, text: 'Değişiklikler sunucuya kaydedildi.' });
    } else {
      const text = UPDATE_ERRORS[result.error] ?? 'Sunucuya yazılamadı. Bağlantıyı kontrol edip yeniden deneyin.';
      setFeedback({ ok: false, text });
    }
    setBusy(false);
    return result;
  };
  const rows = data.Tickets
    .map((t) => ({ ...t, category: ticketCategory(t.subject), sla: ticketSla(t, now) }))
    .filter((t) => (!status || t.status === status) && (!priority || t.priority === priority)
      && (!category || t.category === category) && (!onlyBreached || t.sla.breached)
      && (!source || Boolean(t.webMessageId))
      && (lower(t.subject).includes(q) || lower(t.ticketId).includes(q) || lower(names.get(t.customerId)).includes(q)))
    .sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt));

  const dirty = Boolean(query || status || priority || category || onlyBreached || source);
  const resetFilters = () => { setQuery(''); setStatus(''); setPriority(''); setCategory(''); setOnlyBreached(false); setSource(''); };
  const openDetail = (ticketId) => { setFeedback(null); setMessage(''); setOpenId(ticketId); };

  const columns = [
    { key: 'ticketId', label: 'No', sortable: true },
    {
      key: 'subject', label: 'Konu', render: (t) => (t.webMessageId ? (
        <span className="inline-grid justify-items-start gap-1">
          <button type="button" className="ok-link" aria-haspopup="dialog" onClick={() => openDetail(t.ticketId)}>{t.subject}</button>
          <span className="ok-badge is-info">Web · Gerçek</span>
        </span>
      ) : t.subject),
    },
    {
      key: 'customerId', label: 'Müşteri', sortValue: (t) => names.get(t.customerId), render: (t) => {
        const name = names.get(t.customerId);
        if (!name) return '—';
        return (
          <span className="flex items-center gap-2">
            <CustomerAvatar id={t.customerId} name={name} />
            {onNavigate && screenAccess(role, 'customers')
              ? <button type="button" className="ok-link" onClick={() => onNavigate('customers', { customerId: t.customerId, at: Date.now() })}>{name}</button>
              : name}
          </span>
        );
      },
    },
    // Artan: Düşük → Acil; durum iş akışı sırasıyla.
    { key: 'priority', label: 'Öncelik', sortValue: (t) => PRIORITIES.length - PRIORITIES.indexOf(t.priority), render: (t) => <StatusBadge status={t.priority} /> },
    { key: 'status', label: 'Durum', sortValue: (t) => STATUS.ticket.indexOf(t.status), render: (t) => <StatusBadge status={t.status} /> },
    { key: 'openedAt', label: 'Açılış', sortValue: (t) => Date.parse(t.openedAt), render: (t) => fmtDateTime(t.openedAt) },
    {
      key: 'sla', label: 'Hizmet Süresi', render: (t) => (
        <span className="inline-grid justify-items-start gap-1">
          {t.sla.breached
            ? <span className="ok-badge is-warn">{t.sla.responseBreached ? 'Yanıt ihlali' : 'Çözüm ihlali'}</span>
            : <span className="ok-badge">Süresinde</span>}
          <small className="whitespace-nowrap tabular-nums text-muted-foreground">Yanıt {hours(t.sla.responseHours)} · Çözüm {hours(t.sla.resolutionHours)}</small>
        </span>
      ),
    },
    { key: 'satisfactionScore', label: 'Memnuniyet', sortValue: (t) => t.satisfactionScore ?? -1, render: (t) => (t.satisfactionScore ? `${t.satisfactionScore}/5` : 'Ölçülmedi') },
    {
      key: 'actions', label: 'İşlem', render: (t) => (canResolve && NEXT[t.status] ? (
        <Button size="sm" className="h-7 px-2.5 text-xs" disabled={busy && Boolean(t.webMessageId)} onClick={async () => {
          setMessage('');
          if (t.webMessageId) {
            const result = await saveWebMessage(t, { status: NEXT[t.status][0], assignee: t.assignee ?? '', resolutionNote: t.resolutionNote ?? '' });
            if (!result.ok) openDetail(t.ticketId);
            return;
          }
          run(transitionTicket, { ticketId: t.ticketId, status: NEXT[t.status][0] }, `${t.ticketId}: ${STATUS_LABELS[NEXT[t.status][0]]}`);
        }}>{NEXT[t.status][1]}</Button>
      ) : '—'),
    },
  ];

  return (
    <div className="ok-stack">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Destek talepleri, yanıt ve çözüm süreleri ile şikâyet yoğunluğu.</p>
        {canCreate && <Button onClick={() => { setMessage(''); setCreating(true); }}><Plus className="size-3.5" aria-hidden="true" /> Yeni talep</Button>}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className={CARD}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2>Yanıt ve Çözüm Süreleri</h2>
            <span className="ok-badge">7/24 Hizmet Standardı</span>
          </div>
          <DataTable caption="Yanıt ve Çözüm Süreleri" columns={SLA_COLUMNS} rows={SLA_ROWS} rowKey="id" />
          <dl className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
            <Metric label="Acil yanıt uyum oranı"
              value={<AnimatedNumber value={stats.urgentCompliance.value} format={{ style: 'percent', maximumFractionDigits: 1 }} />}
              hint={`${stats.urgentCompliance.numerator} / ${stats.urgentCompliance.denominator} acil kayıtta ilk yanıt ≤ ${SLA_POLICY.urgent.response} sa`} />
            <Metric label="Gürültü şikâyeti / 1.000 ziyaret"
              value={<AnimatedNumber value={stats.noisePerThousand.value} format={{ maximumFractionDigits: 1 }} />}
              hint={`Fizibilite göstergesi · ${stats.noisePerThousand.numerator} şikâyet / ${stats.noisePerThousand.denominator.toLocaleString('tr-TR')} ziyaret (müşteri-günü)`} />
          </dl>
        </Card>
        <CategoryCard categories={stats.categories} selected={category} onSelect={setCategory} />
      </div>

      <Card className={`${CARD} ok-dense`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2>Destek kayıtları ({rows.length.toLocaleString('tr-TR')})</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-0.5 rounded-lg bg-foreground/6 p-0.5 text-xs" role="group" aria-label="Kayıt kaynağı">
              {SOURCES.map(([value, label]) => (
                <button key={label} type="button" aria-pressed={source === value} onClick={() => setSource(value)}
                  className="h-8 cursor-pointer rounded-md px-3 font-semibold aria-pressed:bg-card aria-pressed:font-bold aria-pressed:shadow-sm dark:aria-pressed:bg-white/12">
                  {value ? `${label} (${webCount})` : label}
                </button>
              ))}
            </div>
            <Button variant="outline" size="sm" className="h-9 px-2.5 text-xs" disabled={web.syncing} onClick={() => web.refresh()}>
              <RefreshCw className="size-3.5" aria-hidden="true" /> {web.syncing ? 'Yenileniyor…' : 'Yenile'}
            </Button>
          </div>
        </div>
        <SearchFilterBar query={query} onQueryChange={setQuery} placeholder="Konu, no veya müşteri ara"
          filters={[
            { id: 'status', label: 'Durum', value: status, options: STATUS.ticket.map((s) => [s, STATUS_LABELS[s]]), onChange: setStatus },
            { id: 'priority', label: 'Öncelik', value: priority, options: PRIORITIES.map((p) => [p, PRIORITY_LABELS[p]]), onChange: setPriority },
            { id: 'category', label: 'Kategori', value: category, options: TICKET_CATEGORIES.map((c) => c.name), onChange: setCategory },
          ]}
          extra={<label className="ok-switch whitespace-nowrap"><input type="checkbox" checked={onlyBreached} onChange={(e) => setOnlyBreached(e.target.checked)} />Yalnız süre aşımı</label>}
          onReset={dirty ? resetFilters : undefined} />
        {message && <p className="ok-note is-success" role="status">{message}</p>}
        {notice}
        <DataTable resetKey={`${query}|${status}|${priority}|${category}|${onlyBreached}|${source}`} caption="Destek kayıtları" columns={columns} rows={rows} rowKey="ticketId"
          emptyTitle={source && !webCount ? 'Henüz web mesajı yok' : 'Eşleşen destek kaydı yok'}
          emptyText={source && !webCount ? 'İletişim formundan gelen mesajlar, sunucuya bağlı oturumda burada görünür.' : 'Filtreleri değiştirin.'} />
      </Card>

      <Modal wide open={Boolean(opened?.webMessageId)} title="Web mesajı" onClose={() => setOpenId('')}>
        {opened?.webMessageId && <WebMessageDetail key={opened.ticketId} ticket={opened} name={names.get(opened.customerId)} role={role}
          editable={canResolve} busy={busy} feedback={feedback} onSave={saveWebMessage} />}
      </Modal>

      <Modal wide open={creating} title="Yeni talep" onClose={() => setCreating(false)}>
        {creating && <TicketForm role={role} onCancel={() => setCreating(false)} onDone={(text) => { setCreating(false); setMessage(text); }} />}
      </Modal>
    </div>
  );
}
