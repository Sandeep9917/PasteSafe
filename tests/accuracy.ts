import { detect } from '../src/detector/detect';
import { SAMPLES } from './samples';

let correct = 0;
let falseAlarms = 0;
let missed = 0;

for (const { text, expected } of SAMPLES) {
  const found = detect(text).map((finding) => finding.value);
  const wrong = found.filter((value) => !expected.includes(value));
  const absent = expected.filter((value) => !found.includes(value));
  correct += found.length - wrong.length;
  falseAlarms += wrong.length;
  missed += absent.length;
  if (wrong.length) console.log(`False alarm: ${text}`);
  if (absent.length) console.log(`Missed:      ${text}`);
}

const percent = (part: number, whole: number) => `${((100 * part) / whole).toFixed(1)}% (${part}/${whole})`;
console.log(`\nSamples:   ${SAMPLES.length}`);
console.log(`Precision: ${percent(correct, correct + falseAlarms)}`);
console.log(`Recall:    ${percent(correct, correct + missed)}`);
