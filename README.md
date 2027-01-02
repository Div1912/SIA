# SIA

Say what you are launching and your budget. SIA finds who fits and asks what each one charges. Type their prices and get one plan: who to back, and the most to pay each. Push back in plain words and the plan changes.

SIA never guesses a price. A creator with no typed price stays out of the plan.

**Live:** [sia-murex.vercel.app](https://sia-murex.vercel.app), no sign in needed. The creators there are still samples and marked so.

Our entry for EnCode 2027 (IIT Guwahati), problem "Spend It Right" by Live2.ai.

## What we found

We learned from 7 lakh YouTube videos of 2018 and 2019, fixed every choice on earlier dates, and opened the final test once. It holds 74,820 later videos by 5,613 creators. Brackets hold the 95% interval.

| Question | Answer |
| --- | --- |
| Does it forecast better than the average of the last ten videos? | **Yes.** Its miss is 11.0% lower (7.3 to 14.2) |
| Than the last five? | **Yes.** 16.2% lower (11.2 to 20.1) |
| For creators it has never seen? | **Yes.** 15.6% lower than the last ten (2.4 to 24.9) |
| Is the 80% range honest? | **Yes.** 79.6% of real results landed inside |
| Do its plans beat the most followed creators? | **Yes.** About 3.0 times the views for the same money (2.4 to 3.6) |
| Do they beat plans made from the last ten average? | **Yes.** 10.3% more views (3.5 to 17.7) |
| Plans made from the last five average? | **Not proven.** 2.9% more (4.0 fewer to 11.1 more) |
| Does a creator under "Pay up to" beat one over it, rupee for rupee? | **Not proven.** 1.08 times (0.76 to 1.49) |
| Did plans bring the views they promised? | **No.** 74% of them. The app now promises less, and that new cut is not tested yet |
| Is one single video easy to call? | **No.** We are typically 2.0 times off, the plain averages 1.85 and 1.89 |

Prices in these tests are simulated, with two price rules. The second one gave the same answers. All figures are in `results/final.json`.

**Why we keep "Pay up to".** It is the price at which our forecasts see as many views for the same money with someone else. It lets a manager answer a quote, and it moves with the plan. What held up in the test is the whole plan, not the promise that each single creator under the limit wins.

## Who is in the app

Today the app runs on `forecasts/sample.json`: invented creators, marked as sample on every screen. They leave when the cards below are ready.

We do not publish rows about one real creator. Our own test showed why: someone who holds the public source file could name two in three of them. Each card will be built from 20 or more real creators with the same topic, a similar size and the same story, such as one big hit. Every number on it is a plain average over all of them. `train.py app` makes the cards.

## Red Pen, tested before it is shown

SIA will correct a list of creators for the same money. Whether that brings more views is not known yet. The rules and the pass marks are in `model/intel/redpen.py`, written before the first run on real videos. We will print the result here, good or bad.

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
| `model/data` | Cleans the YouTube data and takes the names out |
| `model/intel` | The three models, the trend scout, the auditor, the planner for the test, and the test itself |
| `model/*.json` | Test dates and settings, fixed before training |
| `scripts` | Makes the sample files |
| `api` | The one server function. It holds the language model's key |
| `results` | The test results the app shows. Written by the test script, never by hand |

## Make the results again

Needs Python 3.10 or newer with numpy, pandas, lightgbm, xgboost and catboost, about 3 GB of memory, and the YouNiverse files (Zenodo record 4650046) in `raw`.

```
python model/data/clean.py --raw raw --out data
python model/intel/train.py --share data/share --out data/model tune
python model/intel/train.py --share data/share --out data/model final
python model/intel/train.py --share data/share --out data/model app
python model/intel/train.py --share data/share --out data/model redpen
python model/intel/summary.py results/final.json results/summary.json
```

`tune` tries three kinds of model on earlier dates and freezes the best, about 11 minutes on a laptop. `final` opens the test and refuses a second time. We used the earlier dates four times: three full runs, and one that made only the plans again after the auditor turned out to make them worse.

## How it fits together

```
YouTube posts, names taken out
  > three models compete, one is frozen, tested once
  > a forecast file, checked when the app loads it
  > the app: planner, limits and sentences run in the browser
  > one server function asks a language model to read hard messages. It never supplies a number
```

## What it cannot tell you

* The posts are from 2019 and earlier, in English, from channels with over 10,000 followers.
* It has no prices of its own. The tests above used simulated ones, and in the app every price is typed by you.
* Views are not sales, and the data has no age, city or gender.
* The test videos were not ads. A paid video may do worse.

## Credits

* Data: YouNiverse by Manoel Horta Ribeiro and Robert West, CC BY 4.0. We removed names, titles and links.
* Built by Div and Ujjwal. The before and after comparison is ported from Ujjwal's repo, `ukcreations/Spend_IT_Right`.
* Built with AI coding tools.
* The look starts from an earlier app by Div and contributors, redrawn for this one.
* Typefaces: Inter, Newsreader and JetBrains Mono, SIL Open Font License. Icons: Lucide, ISC licence.
