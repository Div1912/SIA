# SIA

Say what you are launching and your budget. Get one plan: who to back, and the most to pay each. Push back in plain words and the plan changes.

Our entry for EnCode 2027 (IIT Guwahati), problem "Spend It Right" by Live2.ai.

**State:** being built. The app runs on `forecasts/sample.json`, which holds invented creators and is marked as sample on every screen. None of its numbers are results.

## Run it

Needs Node 22 or newer.

```
cd app
npm install
npm run dev
```

The language model is optional. Put `GROQ_API_KEY=...` in `app/.env.local` to use it. `node scripts/check-key.mjs` says whether it works. Without it, plain rules read the messages and everything still works.

`npm test` runs the checks. `npm run build` makes the site in `app/dist`.

## What is where

| Folder | What it holds |
| --- | --- |
| `app/src/screens` | The first page, Ask, the plan, and Why not |
| `app/src/shell` | The frame round them: menu, ask box, agents |
| `app/src/ui` | Small parts they share, like the price line |
| `app/src/plan` | The planner, the "Pay up to" limit, and what changes when you push back |
| `app/src/words` | Reads money, creators and requests. Writes the sentences |
| `app/src/data` | Loads and checks the forecast file |
| `forecasts` | The forecast file. The app knows nothing else about the model |
| `model` | The test dates, fixed before training, and the step that cleans the YouTube data |
| `scripts` | Makes the sample files |
| `api` | The one server function. It holds the language model's key |
| `results` | The test results the app shows. Written by the test script, never by hand |

## Credits

* Built by Div and Ujjwal. The before and after comparison is ported from Ujjwal's repo, `ukcreations/Spend_IT_Right`.
* Built with AI coding tools.
* The look starts from an earlier app by Div and contributors, redrawn for this one.
* Typefaces: Inter, Newsreader and JetBrains Mono, SIL Open Font License. Icons: Lucide, ISC licence.
