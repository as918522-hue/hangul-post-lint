/*!
 * hangul-post-lint
 * Pre-publish checker for Korean blog posts (Naver Blog style).
 * Works in the browser (window.HangulPostLint) and in Node (require('./lint')).
 * MIT License
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HangulPostLint = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULTS = {
    // Sentence endings that sound chatty/filler when overused, with max allowed count.
    limitedEndings: [
      { label: '~네요', pattern: '네요', max: 1 },
      { label: '~더라고요', pattern: '더라고요', max: 1 },
      { label: '~거든요', pattern: '거든요', max: 2 }
    ],
    // Intensifiers that weaken copy when repeated.
    fillerWords: ['정말', '진짜', '너무', '완전', '아주', '엄청', '매우'],
    fillerMax: 3,
    // Absolute / superlative expressions that are risky in Korean ad copy (표시광고법 review).
    riskyWords: ['최고', '최초', '1위', 'No.1', '넘버원', '무조건', '100%', '완치', '보장', '부작용 없', '유일', '최저가', '가장 저렴'],
    maxSentenceChars: 90,
    maxParagraphChars: 350,
    ngramSize: 3,
    ngramMinRepeat: 2,
    keyword: '',
    title: '',
    lang: 'ko' // message language: 'ko' or 'en'
  };

  var MESSAGES = {
    ko: {
      endingOveruse: function (label, n, max) { return label + ' 어미가 ' + n + '번 나왔어요 (허용 ' + max + '번). 단정형(~해요/~입니다)으로 바꿔 보세요.'; },
      monotone: function (end) { return '"' + end + '"로 끝나는 문장이 4번 연속이에요. 어미를 섞으면 덜 단조로워요.'; },
      wordRepeat: function (w) { return '같은 단어가 연달아 두 번 나왔어요: "' + w + '"'; },
      selfGenitive: function (s) { return '"' + s + '"처럼 같은 말이 "의"로 반복돼 어색해요.'; },
      phraseRepeat: function (p, n) { return '"' + p + '" 구절이 글에서 ' + n + '번 반복돼요.'; },
      filler: function (w, n, max) { return '"' + w + '" 표현을 ' + n + '번 썼어요 (권장 ' + max + '번 이하).'; },
      adRisk: function (w) { return '"' + w + '" 같은 표현은 근거 없이 쓰면 광고 표현 문제가 될 수 있어요. 출처나 근거가 있는지 확인하세요.'; },
      longSentence: function (n, max) { return '문장이 ' + n + '자예요 (권장 ' + max + '자 이하). 나눠 쓰면 모바일에서 읽기 편해요.'; },
      longParagraph: function (n, max) { return '문단이 ' + n + '자예요 (권장 ' + max + '자 이하).'; },
      kwMissing: function (k) { return '본문에 키워드가 없어요: "' + k + '"'; },
      kwTitle: function (k) { return '제목에 키워드가 없어요: "' + k + '"'; },
      kwIntro: function () { return '첫 문단에 키워드가 없어요.'; },
      kwStuffing: function (d) { return '키워드가 1,000자당 ' + d + '번으로 많아요. 반복이 과하면 어색해요.'; }
    },
    en: {
      endingOveruse: function (label, n, max) { return 'The ' + label + ' ending appears ' + n + ' times (max ' + max + '). It reads as filler; use a plain declarative ending (~해요/~입니다).'; },
      monotone: function (end) { return '4 sentences in a row end with "' + end + '". Vary the endings to avoid a monotone rhythm.'; },
      wordRepeat: function (w) { return 'Same word twice in a row: "' + w + '"'; },
      selfGenitive: function (s) { return '"' + s + '" repeats the same noun around 의 ("X of X"), a typical drafting glitch.'; },
      phraseRepeat: function (p, n) { return 'The phrase "' + p + '" is repeated ' + n + ' times in the post.'; },
      filler: function (w, n, max) { return 'Intensifier "' + w + '" used ' + n + ' times (recommended max ' + max + ').'; },
      adRisk: function (w) { return '"' + w + '" is an absolute/superlative claim. Without evidence it can violate Korean ad-labeling rules.'; },
      longSentence: function (n, max) { return 'Sentence is ' + n + ' chars (recommended max ' + max + '). Split it for mobile readers.'; },
      longParagraph: function (n, max) { return 'Paragraph is ' + n + ' chars (recommended max ' + max + ').'; },
      kwMissing: function (k) { return 'Keyword not found in the body: "' + k + '"'; },
      kwTitle: function (k) { return 'Keyword missing from the title: "' + k + '"'; },
      kwIntro: function () { return 'Keyword does not appear in the first paragraph.'; },
      kwStuffing: function (d) { return 'Keyword density is ' + d + ' per 1,000 chars, which reads as stuffing.'; }
    }
  };

  function merge(base, extra) {
    var out = {};
    var k;
    for (k in base) out[k] = base[k];
    if (extra) for (k in extra) if (extra[k] !== undefined && extra[k] !== null) out[k] = extra[k];
    return out;
  }

  function escapeRegExp(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function countOccurrences(text, needle) {
    if (!needle) return 0;
    var re = new RegExp(escapeRegExp(needle), 'g');
    var m = text.match(re);
    return m ? m.length : 0;
  }

  // Split into paragraphs: each non-empty line block (Naver editor posts are line-oriented).
  function splitParagraphs(text) {
    var paras = [];
    var re = /[^\n]+/g;
    var m;
    while ((m = re.exec(text)) !== null) {
      var raw = m[0];
      if (raw.trim().length === 0) continue;
      paras.push({ text: raw, index: m.index });
    }
    return paras;
  }

  // Split into sentences: end at . ! ? …, a "~" followed by space (common in blog copy), or line break.
  function splitSentences(text) {
    var out = [];
    var re = /(?:[^.!?…~\n]|~(?![\s]|$))+[.!?…~]*/g;
    var m;
    while ((m = re.exec(text)) !== null) {
      var raw = m[0];
      var trimmed = raw.replace(/\s+$/, '');
      var lead = raw.length - raw.replace(/^\s+/, '').length;
      if (trimmed.trim().length === 0) continue;
      out.push({ text: trimmed.slice(lead), index: m.index + lead });
    }
    return out;
  }

  function sentenceCore(s) {
    // strip trailing punctuation, emoji-ish symbols and closing quotes
    return s.replace(/[\s.!?…~^"'”’)\]]+$/g, '').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]+$/u, '').replace(/[\s.!?…~^]+$/g, '');
  }

  function excerpt(text, index, length) {
    var start = Math.max(0, index - 15);
    var end = Math.min(text.length, index + length + 15);
    return (start > 0 ? '…' : '') + text.slice(start, end).replace(/\n/g, ' ') + (end < text.length ? '…' : '');
  }

  function lint(body, options) {
    var opt = merge(DEFAULTS, options);
    var text = String(body || '').replace(/\r\n?/g, '\n');
    var issues = [];
    var M = MESSAGES[opt.lang] || MESSAGES.ko;

    function add(rule, severity, message, index, length) {
      issues.push({
        rule: rule,
        severity: severity,
        message: message,
        index: index,
        length: length,
        excerpt: index >= 0 ? excerpt(text, index, length) : ''
      });
    }

    var paragraphs = splitParagraphs(text);
    var sentences = splitSentences(text);

    // 1. Limited sentence endings
    opt.limitedEndings.forEach(function (rule) {
      var hits = [];
      sentences.forEach(function (s) {
        var core = sentenceCore(s.text);
        if (core.slice(-rule.pattern.length) === rule.pattern) {
          hits.push({ index: s.index + core.length - rule.pattern.length, length: rule.pattern.length });
        }
      });
      if (hits.length > rule.max) {
        hits.slice(rule.max).forEach(function (h) {
          add('ending-overuse', 'warn', M.endingOveruse(rule.label, hits.length, rule.max), h.index, h.length);
        });
      }
    });

    // 2. Same ending used on many consecutive sentences (monotone rhythm)
    var run = 1;
    for (var i = 1; i < sentences.length; i++) {
      var a = sentenceCore(sentences[i - 1].text).slice(-2);
      var b = sentenceCore(sentences[i].text).slice(-2);
      if (a && a === b && /[가-힣]{2}/.test(a)) {
        run++;
        if (run === 4) {
          add('monotone-ending', 'info', M.monotone(b), sentences[i].index, sentences[i].text.length);
        }
      } else run = 1;
    }

    // 3. Immediate word repeat ("정말 정말") and "X의 X" self-genitive ("구성의 구성")
    var dupRe = /(^|[\s,])([가-힣A-Za-z0-9]{2,})\s+\2(?=[\s,.!?]|$)/gm;
    var m;
    while ((m = dupRe.exec(text)) !== null) {
      var at = m.index + m[1].length;
      add('word-repeat', 'error', M.wordRepeat(m[2]), at, m[0].length - m[1].length);
    }
    var selfGenRe = /([가-힣]{2,})의\s+\1(?![가-힣]{2,})/g;
    while ((m = selfGenRe.exec(text)) !== null) {
      add('self-genitive', 'error', M.selfGenitive(m[0]), m.index, m[0].length);
    }

    // 4. Repeated phrases (word n-grams) across the post
    var tokRe = /[가-힣A-Za-z0-9%]+/g;
    var tokens = [];
    while ((m = tokRe.exec(text)) !== null) tokens.push({ w: m[0], index: m.index, end: m.index + m[0].length });
    var n = opt.ngramSize;
    var seen = {};
    for (var t = 0; t + n <= tokens.length; t++) {
      // do not cross paragraph breaks
      var span = text.slice(tokens[t].index, tokens[t + n - 1].end);
      if (span.indexOf('\n') !== -1) continue;
      var key = tokens.slice(t, t + n).map(function (x) { return x.w; }).join(' ');
      if (key.replace(/\s/g, '').length < 6) continue;
      (seen[key] = seen[key] || []).push({ index: tokens[t].index, length: span.length });
    }
    Object.keys(seen).forEach(function (key) {
      var list = seen[key];
      if (list.length >= opt.ngramMinRepeat) {
        list.slice(1).forEach(function (h) {
          add('phrase-repeat', 'warn', M.phraseRepeat(key, list.length), h.index, h.length);
        });
      }
    });

    // 5. Filler / intensifier overuse
    opt.fillerWords.forEach(function (w) {
      var re = new RegExp('(^|[^가-힣])(' + escapeRegExp(w) + ')', 'g');
      var hits = [];
      var mm;
      while ((mm = re.exec(text)) !== null) hits.push(mm.index + mm[1].length);
      if (hits.length > opt.fillerMax) {
        hits.slice(opt.fillerMax).forEach(function (idx) {
          add('filler-overuse', 'info', M.filler(w, hits.length, opt.fillerMax), idx, w.length);
        });
      }
    });

    // 6. Risky ad expressions
    opt.riskyWords.forEach(function (w) {
      var re = new RegExp(escapeRegExp(w), 'g');
      var mm;
      while ((mm = re.exec(text)) !== null) {
        add('ad-risk', 'warn', M.adRisk(w), mm.index, w.length);
      }
    });

    // 7. Long sentences / paragraphs
    sentences.forEach(function (s) {
      if (s.text.length > opt.maxSentenceChars) {
        add('long-sentence', 'info', M.longSentence(s.text.length, opt.maxSentenceChars), s.index, s.text.length);
      }
    });
    paragraphs.forEach(function (p) {
      if (p.text.length > opt.maxParagraphChars) {
        add('long-paragraph', 'info', M.longParagraph(p.text.length, opt.maxParagraphChars), p.index, p.text.length);
      }
    });

    // 8. Keyword checks
    var keywordInfo = null;
    if (opt.keyword) {
      var kwCount = countOccurrences(text, opt.keyword);
      var noSpace = text.replace(/\s/g, '').length || 1;
      var inTitle = opt.title ? opt.title.indexOf(opt.keyword) !== -1 : null;
      var firstPara = paragraphs.length ? paragraphs[0].text : '';
      keywordInfo = {
        keyword: opt.keyword,
        count: kwCount,
        per1000Chars: Math.round((kwCount / noSpace) * 1000 * 10) / 10,
        inTitle: inTitle,
        inFirstParagraph: firstPara.indexOf(opt.keyword) !== -1
      };
      if (kwCount === 0) add('keyword-missing', 'error', M.kwMissing(opt.keyword), -1, 0);
      if (inTitle === false) add('keyword-title', 'warn', M.kwTitle(opt.keyword), -1, 0);
      if (kwCount > 0 && !keywordInfo.inFirstParagraph) add('keyword-intro', 'info', M.kwIntro(), -1, 0);
      if (keywordInfo.per1000Chars > 8) add('keyword-stuffing', 'warn', M.kwStuffing(keywordInfo.per1000Chars), -1, 0);
    }

    issues.sort(function (x, y) { return (x.index < 0 ? -1 : x.index) - (y.index < 0 ? -1 : y.index); });

    var weights = { error: 8, warn: 4, info: 1 };
    var penalty = issues.reduce(function (sum, it) { return sum + weights[it.severity]; }, 0);

    return {
      stats: {
        chars: text.length,
        charsNoSpace: text.replace(/\s/g, '').length,
        paragraphs: paragraphs.length,
        sentences: sentences.length
      },
      keyword: keywordInfo,
      score: Math.max(0, 100 - penalty),
      issues: issues
    };
  }

  // Build an xAI chat-completions request that asks Grok to fix ONLY the flagged problems.
  // Shared by the web demo and the CLI so both send the same instructions.
  var GROK_SYSTEM_PROMPT =
    'You edit Korean blog posts. Fix ONLY the problems listed by the linter. ' +
    'Keep every fact, number, name, price and the author\'s voice. Do not add new claims, superlatives or emojis. ' +
    'Replace unsupported absolute claims (e.g. 최고, 1위, 무조건) with concrete, modest wording. ' +
    'Keep the paragraph/line structure. Return only the full corrected post in Korean.';

  function buildGrokRequest(text, result, model) {
    var findings = result.issues.map(function (i) {
      return { rule: i.rule, severity: i.severity, message: i.message, excerpt: i.excerpt };
    });
    return {
      model: model || 'grok-4.7',
      messages: [
        { role: 'system', content: GROK_SYSTEM_PROMPT },
        { role: 'user', content: 'Linter findings (JSON):\n' + JSON.stringify(findings, null, 2) + '\n\nPost:\n' + text }
      ]
    };
  }

  return {
    lint: lint,
    DEFAULTS: DEFAULTS,
    splitSentences: splitSentences,
    splitParagraphs: splitParagraphs,
    buildGrokRequest: buildGrokRequest,
    GROK_API_URL: 'https://api.x.ai/v1/chat/completions'
  };
});
