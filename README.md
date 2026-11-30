# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/mianfei-moxing/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/mianfei-moxing/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar ranks the 40 pre-token protocols on DefiLlama's watchlist — plus every rankable pre-token protocol below the $50M floor (186 in this snapshot) — by an implied token value derived from the sealed snapshot's own figures, and gives every row a concrete farm plan with costs and times. The value model is a fitted log-log curve of market cap on TVL plus a shrunk category adjustment, chosen by a five-fold out-of-sample test of seven methods, and every row carries a bootstrap p10-p90 range and an expected value (implied value weighted by the launch odds of its kind). Every one of the 226 rows carries a farm plan researched per protocol, against the protocol's own pages and docs, with its cost, time and honest caveats — including the rows with no points program, an already-traded token, or an institutional-only front end, which say so instead of pretending there is something to farm. The dashboard filters by points program, confidence and launch odds, and shows the live comparables behind each category adjustment.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=wqybmq36&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
