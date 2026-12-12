'use strict';
const assert = require('assert');
const { lint } = require('./lint');

function rules(r) { return r.issues.map((i) => i.rule); }
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok -', name); }

test('clean post has no issues', () => {
  const r = lint('오늘은 성수동 카페를 소개해요.\n창가 자리가 넓어서 노트북 작업하기 좋아요.\n주말에는 오전 10시에 문을 엽니다.');
  assert.deepStrictEqual(r.issues, []);
  assert.strictEqual(r.score, 100);
  assert.strictEqual(r.stats.paragraphs, 3);
  assert.strictEqual(r.stats.sentences, 3);
});

test('~네요 over limit is flagged after the first one', () => {
  const r = lint('분위기가 좋네요. 커피도 맛있네요. 직원도 친절하네요.');
  const hits = r.issues.filter((i) => i.rule === 'ending-overuse');
  assert.strictEqual(hits.length, 2);
});

test('~더라고요 with trailing emoji/tilde still counts', () => {
  const r = lint('생각보다 넓더라고요~ 사람도 많더라고요!');
  assert.strictEqual(r.issues.filter((i) => i.rule === 'ending-overuse').length, 1);
});

test('self-genitive "구성의 구성" is an error', () => {
  const r = lint('이번 세트 구성의 구성이 알차요.');
  assert.ok(rules(r).includes('self-genitive'));
});

test('immediate word repeat', () => {
  const r = lint('정말 정말 맛있어요.');
  assert.ok(rules(r).includes('word-repeat'));
});

test('repeated 3-word phrase across paragraphs', () => {
  const r = lint('주차 공간이 넉넉한 편이에요.\n그리고 주차 공간이 넉넉한 덕분에 편했어요.');
  assert.ok(rules(r).includes('phrase-repeat'));
});

test('risky ad words', () => {
  const r = lint('지역 최고 맛집, 무조건 만족 보장!');
  assert.strictEqual(r.issues.filter((i) => i.rule === 'ad-risk').length, 3);
});

test('keyword checks', () => {
  const r = lint('첫 문단입니다.\n성수 카페 이야기예요.', { keyword: '성수 카페', title: '주말 나들이' });
  assert.strictEqual(r.keyword.count, 1);
  assert.strictEqual(r.keyword.inTitle, false);
  assert.strictEqual(r.keyword.inFirstParagraph, false);
  assert.ok(rules(r).includes('keyword-title'));
  assert.ok(rules(r).includes('keyword-intro'));
  const missing = lint('본문', { keyword: '없는키워드' });
  assert.ok(rules(missing).includes('keyword-missing'));
});

test('long sentence', () => {
  const r = lint('가'.repeat(120) + '요.');
  assert.ok(rules(r).includes('long-sentence'));
});

test('filler overuse beyond 3', () => {
  const r = lint('너무 좋아요. 너무 커요. 너무 밝아요. 너무 편해요. 너무 싸요.');
  assert.strictEqual(r.issues.filter((i) => i.rule === 'filler-overuse').length, 2);
});

test('CRLF input is normalized', () => {
  const r = lint('첫 줄이에요.\r\n둘째 줄이에요.');
  assert.strictEqual(r.stats.paragraphs, 2);
});

test('English messages with lang: en', () => {
  const r = lint('정말 정말 좋아요.', { lang: 'en' });
  assert.ok(r.issues[0].message.startsWith('Same word twice in a row'));
});

test('Grok request carries findings and post', () => {
  const { buildGrokRequest } = require('./lint');
  const text = '정말 정말 좋아요.';
  const req = buildGrokRequest(text, lint(text));
  assert.strictEqual(req.model, 'grok-4.7');
  assert.strictEqual(req.messages[0].role, 'system');
  assert.ok(req.messages[1].content.includes('word-repeat'));
  assert.ok(req.messages[1].content.endsWith(text));
});

console.log(`\n${passed} tests passed`);
