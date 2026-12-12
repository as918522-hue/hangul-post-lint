#!/usr/bin/env node
/*
 * hangul-post-lint CLI
 *
 *   node cli.js post.txt [--keyword 키워드] [--title "제목"] [--json] [--fail-under 70]
 *   node cli.js post.txt --grok            # ask Grok to rewrite only the flagged sentences
 *
 * --grok needs XAI_API_KEY in the environment. Model defaults to grok-4.7 (override with --model).
 */
'use strict';
const fs = require('fs');
const { lint } = require('./lint');

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json' || a === '--grok') args[a.slice(2)] = true;
    else if (a.startsWith('--')) args[a.slice(2)] = argv[++i];
    else args._.push(a);
  }
  return args;
}

const ICON = { error: 'x', warn: '!', info: '-' };

function printReport(file, result) {
  const s = result.stats;
  console.log(`\n${file}`);
  console.log(`  ${s.charsNoSpace}자(공백 제외) / ${s.paragraphs}문단 / ${s.sentences}문장 / 점수 ${result.score}`);
  if (result.keyword) {
    const k = result.keyword;
    console.log(`  키워드 "${k.keyword}": ${k.count}회, 1,000자당 ${k.per1000Chars}회, 제목 ${k.inTitle === null ? '?' : k.inTitle ? 'O' : 'X'}, 첫 문단 ${k.inFirstParagraph ? 'O' : 'X'}`);
  }
  if (!result.issues.length) { console.log('  문제 없음'); return; }
  for (const it of result.issues) {
    console.log(`  [${ICON[it.severity]}] ${it.rule}: ${it.message}${it.excerpt ? `\n      ${it.excerpt}` : ''}`);
  }
}

async function grokRewrite(text, result, model) {
  const key = process.env.XAI_API_KEY;
  if (!key) throw new Error('XAI_API_KEY 환경 변수가 없어요. https://console.x.ai 에서 키를 만든 뒤 설정하세요.');
  const flagged = result.issues
    .filter((i) => i.index >= 0)
    .map((i) => ({ rule: i.rule, message: i.message, excerpt: i.excerpt }));
  const res = await fetch('https://api.x.ai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'system',
          content:
            'You edit Korean blog posts. Fix ONLY the problems listed by the linter. Keep facts, numbers, names and the author\'s voice. Do not add new claims. Return the full corrected post in Korean, nothing else.'
        },
        { role: 'user', content: `Linter findings (JSON):\n${JSON.stringify(flagged, null, 2)}\n\nPost:\n${text}` }
      ]
    })
  });
  if (!res.ok) throw new Error(`xAI API ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.choices[0].message.content;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args._.length) {
    console.error('usage: node cli.js <post.txt> [--keyword K] [--title T] [--json] [--fail-under N] [--grok] [--model M]');
    process.exit(2);
  }
  let worst = 100;
  for (const file of args._) {
    const text = fs.readFileSync(file, 'utf8');
    const result = lint(text, { keyword: args.keyword, title: args.title });
    worst = Math.min(worst, result.score);
    if (args.json) console.log(JSON.stringify({ file, ...result }, null, 2));
    else printReport(file, result);
    if (args.grok && result.issues.length) {
      const fixed = await grokRewrite(text, result, args.model || 'grok-4.7');
      console.log('\n--- Grok 수정안 ---\n' + fixed);
      const after = lint(fixed, { keyword: args.keyword, title: args.title });
      console.log(`\n수정 후 점수: ${result.score} -> ${after.score} (남은 지적 ${after.issues.length}개)`);
    }
  }
  if (args['fail-under'] && worst < Number(args['fail-under'])) process.exit(1);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
