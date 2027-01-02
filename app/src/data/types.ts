// The forecast file is the only thing the app knows about the model.

export interface Topic {
  id: string
  name: string
  /** Expected change in the number of videos over the next four weeks. 0.12 is 12% more. */
  growth: number
  low: number
  high: number
  /** Views that videos on this topic get now, against what their creators usually get. 1.1 is a tenth more. */
  heat?: number
  /** True only when older posts showed that this growth moves views. */
  proven: boolean
}

export interface Forecast {
  topic: string
  /** tutorial, review, haul and so on. `any` means all her videos on the topic. */
  kind: string
  /** How many of her earlier videos of this kind are behind the forecast. */
  videos: number
  liftOnUsual: number
  low: number
  middle: number
  high: number
  expected: number
  expectedNoTrend: number
}

export interface Creator {
  code: string
  followers: number
  /** Share of her recent videos on each topic. */
  topics: Record<string, number>
  usualViews: number
  forecasts: Forecast[]
  trustFactor: number
  audit: { state: 'clear' | 'check' | 'thin'; note: string; proven: boolean
    /** True when tests showed that creators flagged for this reason flop more often, so a plan buys only one video. Missing means no: the flag is a warning. */
    oneVideo?: boolean }
  rising: { is: boolean; proven: boolean; ratio: number }
  /** Simulated price of one video. */
  startPrice: number
}

export interface ForecastFile {
  version: 1
  /** sample: invented. standin: every creator is a mix of five real ones, so nobody can be picked out. */
  mode: 'sample' | 'standin'
  today: string
  haircut: number
  correlation: number
  topics: Topic[]
  creators: Creator[]
}
