// Selbstpruefung: npm run script -- lib/utils/compare.check.ts
import assert from 'node:assert/strict';
import { compareAnswer } from './compare';

assert.equal(compareAnswer('отказываться', 'отказываться (от чего-либо)'), 'exact');
assert.equal(compareAnswer('отказываться от чего-либо', 'отказываться (от чего-либо)'), 'exact');
assert.equal(compareAnswer('судить', 'оценивать, судить (nach + Dat. — по)'), 'exact');
assert.equal(compareAnswer('заражать', 'прикалывать (значок); заражать'), 'exact');
assert.equal(compareAnswer('дом', 'отказываться (от чего-либо)'), 'wrong');
console.log('compare ok');
