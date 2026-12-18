'use strict';
// Quick offline sanity test for the PDF text parser: `npm run test:parser`
const assert = require('node:assert');
const { parseText } = require('../electron/parser.cjs');

const sample = `
GENERAL KNOWLEDGE TEST
Page 1
1. What is the capital of Turkey?
A) Istanbul
B) Ankara
C) Izmir
D) Bursa
E) Antalya
2. Which gas do plants absorb? A) Oxygen B) Nitrogen C) Carbon dioxide D) Helium
3) 7 x 8 = ?
A. 54
B. 56
C. 58
D. 64
4. Su 100 °C'de ne olur?
a) Donar
b) Kaynar
c) Kırılır
d) Kokar
Sayfa 2
5. Which of the following is a prime number?
A) 4
B) 6
C) 9
D) 11

ANSWER KEY
1-B 2-C 3-B
4. B 5. D
`;

const r = parseText(sample);
assert.strictEqual(r.questions.length, 5, 'question count');
assert.deepStrictEqual(r.questions.map((q) => q.correct), ['B', 'C', 'B', 'B', 'D']);
assert.strictEqual(r.questions[0].options.length, 5);
assert.strictEqual(r.questions[1].options.length, 4, 'inline options');
assert.strictEqual(r.questions[1].options[2].text, 'Carbon dioxide');
assert.strictEqual(r.questions[2].options[1].text, '56');
assert.strictEqual(r.questions[3].options[1].text, 'Kaynar', 'lowercase options');
assert.ok(r.hasKey);
assert.strictEqual(r.warnings.length, 0);

// Trailing key without header, and inline "Cevap:" lines
const r2 = parseText(`1. Foo?\nA) a\nB) b\n2. Bar?\nA) a\nB) b\nCevap: B\n3. Baz?\nA) a\nB) b\n1-A\n2-B\n3-A`);
assert.deepStrictEqual(r2.questions.map((q) => q.correct), ['A', 'B', 'A']);

// Hyphen-numbered Turkish questions + short explicit Cevap Anahtarı (2 questions)
const r3 = parseText(`1- Hangisi gezegendir?\nA) Ay\nB) Mars\n2- 2+2 kaçtır?\nA) 4\nB) 5\nCevap Anahtarı: 1-B 2-A`);
assert.strictEqual(r3.questions.length, 2);
assert.deepStrictEqual(r3.questions.map((q) => q.correct), ['B', 'A']);

console.log('parser OK:', r.questions.length, 'questions (+ extra cases passed)');
