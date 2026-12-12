# hangul-post-lint

[![tests](https://github.com/as918522-hue/hangul-post-lint/actions/workflows/test.yml/badge.svg)](https://github.com/as918522-hue/hangul-post-lint/actions/workflows/test.yml)

**Pre-publish linter for Korean blog posts.** Paste a draft, get every line that will make it read like filler, sound repetitive, or get flagged as risky ad copy, before it goes live.

**Live demo:** https://as918522-hue.github.io/hangul-post-lint/ (Korean / English UI; linting runs fully in your browser)

![hangul-post-lint web demo](screenshot.jpg)

한국어 블로그 원고(네이버 블로그 등)를 발행 전에 검사하는 도구예요. 말투 반복, 같은 구절 반복, 광고 위험 표현, 키워드 위치를 잡아내고, 원하면 Grok이 지적된 부분만 고친 수정안을 만들어요.

## Why

We publish client blog posts for small businesses every day at a Korean marketing agency. The most common reasons a draft had to be pulled back were always the same:

- the same chatty ending over and over (`~네요`, `~더라고요`)
- broken repetitions that slip out of drafting/expansion, like `구성의 구성`, `정말 정말`
- the same 3-word phrase pasted into two paragraphs
- superlatives with no evidence (`최고`, `1위`, `무조건`, `100%`), which are a problem under Korean ad-labeling rules
- the target keyword missing from the title or the opening

This tool packages those checks as standalone rules with exact positions, so a draft can be checked in a second, by a person or in a publishing pipeline.

## Checks

| Rule | Severity | What it catches |
| --- | --- | --- |
| `ending-overuse` | warn | `~네요` (>1), `~더라고요` (>1), `~거든요` (>2) sentence endings |
| `monotone-ending` | info | 4+ consecutive sentences with the same ending |
| `word-repeat` | error | the same word twice in a row (`정말 정말`) |
| `self-genitive` | error | `X의 X` repetitions (`구성의 구성`) |
| `phrase-repeat` | warn | the same 3-word phrase appearing more than once |
| `filler-overuse` | info | intensifiers (`정말`, `진짜`, `너무`, `완전`...) used more than 3 times |
| `ad-risk` | warn | superlative/absolute claims that need evidence (`최고`, `최초`, `1위`, `무조건`, `100%`, `보장`...) |
| `long-sentence` / `long-paragraph` | info | sentences over 90 chars, paragraphs over 350 chars (mobile readability) |
| `keyword-*` | error/warn/info | keyword missing, not in title, not in first paragraph, or stuffed (>8 per 1,000 chars) |

Each issue has a character offset, length and excerpt. The result also includes stats (chars with/without spaces, paragraphs, sentences) and a 0-100 score. All limits and word lists are options.

## Example

Input: [`sample.txt`](sample.txt), a short cafe review with the problems we see most often.

```
$ node cli.js sample.txt --keyword "성수 카페" --title "주말 나들이 기록" --lang en

sample.txt
  181 chars (no spaces) / 5 paragraphs / 12 sentences / score 57
  keyword "성수 카페": 1x, 5.5 per 1,000 chars, in title X, in first paragraph X
  [!] keyword-title: Keyword missing from the title: "성수 카페"
  [-] keyword-intro: Keyword does not appear in the first paragraph.
  [!] ending-overuse: The ~네요 ending appears 2 times (max 1). It reads as filler; use a plain declarative ending (~해요/~입니다).
      … 좋네요. 커피도 정말 맛있네요. 이번 디저트 세트 구성의…
  [x] self-genitive: "구성의 구성" repeats the same noun around 의 ("X of X"), a typical drafting glitch.
      …있네요. 이번 디저트 세트 구성의 구성이 알차서 정말 만족했어요.…
  [!] ending-overuse: The ~더라고요 ending appears 2 times (max 1). It reads as filler; use a plain declarative ending (~해요/~입니다).
      …친절하더라고요. 가격도 괜찮더라고요. 주차 공간이 넉넉한 편이…
  [!] phrase-repeat: The phrase "주차 공간이 넉넉한" is repeated 2 times in the post.
      …라 차를 가져가도 편해요. 주차 공간이 넉넉한 덕분에 오래 머물렀어요. …
  [!] ad-risk: "최고" is an absolute/superlative claim. Without evidence it can violate Korean ad-labeling rules.
      …에 오래 머물렀어요. 동네 최고 카페라고 자신 있게 말할 …
  [!] ad-risk: "무조건" is an absolute/superlative claim. Without evidence it can violate Korean ad-labeling rules.
      … 말할 수 있어요. 재방문 무조건 할 거예요. 정말 정말 추…
  [x] word-repeat: Same word twice in a row: "정말"
      …재방문 무조건 할 거예요. 정말 정말 추천해요!
  [-] filler-overuse: Intensifier "정말" used 5 times (recommended max 3).
      …재방문 무조건 할 거예요. 정말 정말 추천해요!
  [-] filler-overuse: Intensifier "정말" used 5 times (recommended max 3).
      … 무조건 할 거예요. 정말 정말 추천해요!
```

## Use it

### Browser

Open the [live demo](https://as918522-hue.github.io/hangul-post-lint/) or `index.html`. Click an issue to jump to the highlighted text.

### Node

```bash
node cli.js post.txt --keyword "성수 카페" --title "성수 카페 추천"
node cli.js drafts/*.txt --json            # machine-readable output
node cli.js post.txt --fail-under 80        # exit 1 if any post scores below 80 (CI / publishing gate)
node cli.js post.txt --lang en              # English messages
```

```js
const { lint } = require('./lint');
const result = lint(text, { keyword: '성수 카페', title: '성수 카페 추천', maxSentenceChars: 80 });
console.log(result.score, result.issues);
```

### Fix with Grok

The linter finds problems; Grok fixes them. Both the web demo and the CLI send the post plus the linter findings to the xAI API (`grok-4.7` by default) with strict instructions: fix only what was flagged, keep every fact, number and name, add no new claims. The rewrite is linted again so you see the score change and can check that nothing new slipped in.

- **Web:** paste your xAI API key in the "Grok으로 고치기" panel. The key stays in your browser (localStorage) and is sent only to `api.x.ai`.
- **CLI:** `--grok` sends the post and the linter findings to the xAI API and asks Grok to fix only the flagged problems without adding new claims. The rewrite is linted again so you can see the score change.

```bash
export XAI_API_KEY=your_key      # https://console.x.ai
node cli.js post.txt --grok                    # default model: grok-4.7
node cli.js post.txt --grok --model grok-4.7
```

## Tests

```bash
node test.js
```

Tests run on every push via GitHub Actions. No dependencies. Works in any modern browser and Node 18+.

## License

MIT
