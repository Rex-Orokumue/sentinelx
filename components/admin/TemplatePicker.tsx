// A plain GET form, so it needs no client code: the new-cup page reads the choice from the URL.
export function TemplatePicker({
  templates,
  selected,
  start,
  action,
}: {
  templates: { id: string; name: string }[]
  selected?: string
  start?: string
  action?: string
}) {
  const field = 'rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-violet-500 focus:outline-none'
  return (
    <form method="get" action={action} className="mb-4 flex flex-wrap items-end gap-2 rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <label className="min-w-0 flex-1 text-xs text-slate-400">
        Template
        <select name="template" defaultValue={selected ?? ''} required className={`${field} mt-1 block w-full`}>
          <option value="" disabled>Choose a template</option>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
      </label>
      <label className="text-xs text-slate-400">
        Start date
        <input type="date" name="start" defaultValue={start} required className={`${field} mt-1 block`} />
      </label>
      <button type="submit" className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-bold text-white hover:bg-violet-500">
        Fill in
      </button>
    </form>
  )
}
