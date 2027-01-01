import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

/** The one box. Enter sends, Shift and Enter makes a new line. */
export function Box({ label, hint, button, rows, small, onSend, focus }: { label: string; hint: string; button: string; rows: number; small?: boolean; onSend: (t: string) => void; focus?: boolean }) {
  const [text, setText] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (focus) ref.current?.focus({ preventScroll: true })
  }, [focus])
  const send = () => {
    const t = text.trim()
    if (!t) return ref.current?.focus()
    setText('')
    onSend(t)
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send()
    }
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); send() }} className={`${small ? 'flex items-end' : ''} rounded-[4px] border border-ink bg-sheet focus-within:ring-1 focus-within:ring-ink`}>
      <label className="sr-only" htmlFor="box">{label}</label>
      <textarea
        id="box" ref={ref} rows={rows} value={text} placeholder={hint} maxLength={1200}
        onChange={(e) => setText(e.target.value)} onKeyDown={key}
        className={`block w-full min-w-0 resize-none bg-transparent px-4 text-[17px] outline-none! placeholder:text-soft ${small ? 'field-sizing-content max-h-32 py-4' : 'pt-3'}`}
      />
      <div className="flex justify-end p-2">
        <button type="submit" className="btn btn-main">{button}</button>
      </div>
    </form>
  )
}
