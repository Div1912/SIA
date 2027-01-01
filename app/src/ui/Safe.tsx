import { Component, type ReactNode } from 'react'

/** If something breaks, say so and offer a way on. Never a white page. */
export class Safe extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false }
  static getDerivedStateFromError = () => ({ broken: true })
  override render() {
    if (!this.state.broken) return this.props.children
    const again = (clear: boolean) => () => {
      if (clear) try { localStorage.removeItem('plans-v1') } catch { /* nothing saved */ }
      location.reload()
    }
    return (
      <main role="alert" className="grid min-h-dvh place-items-center bg-linear-to-br from-sky to-lilac p-5">
        <div className="crystal max-w-[520px] p-8 text-center sm:p-10">
          <h1 className="display text-[38px]">Something broke.<br /><span className="quiet">That is on me.</span></h1>
          <p className="mt-4 text-soft">Load the page again and your plan should be here. If it breaks again, start fresh.</p>
          <div className="mt-7 flex flex-wrap justify-center gap-2.5"><button type="button" className="btn-primary" onClick={again(false)}>Load again</button><button type="button" className="btn-glass" onClick={again(true)}>Start fresh</button></div>
        </div>
      </main>
    )
  }
}
