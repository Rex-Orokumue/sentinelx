import { whatsappShareUrl } from '@/lib/tournaments/announcement-text'
import { CopyButton } from './CopyButton'

export function PromoKit({ text, posterHref }: { text: { en: string; pcm: string }; posterHref: string }) {
  return (
    <div className="space-y-4">
      {([['English', text.en], ['Pidgin', text.pcm]] as const).map(([language, message]) => (
        <div key={language} className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <h3 className="text-xs font-bold uppercase tracking-widest text-slate-500">{language}</h3>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-200">{message}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <CopyButton text={message} label={`Copy ${language}`} />
            <a
              href={whatsappShareUrl(message)}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-500"
            >
              Share to WhatsApp
            </a>
          </div>
        </div>
      ))}
      <a href={posterHref} download="poster.png" className="inline-block text-sm font-bold text-violet-400 hover:text-violet-300">
        Download the poster
      </a>
    </div>
  )
}
