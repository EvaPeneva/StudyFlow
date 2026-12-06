import { strict as assert } from 'node:assert';
import { orbitProgress } from '../src/study-orbit.js';
assert.deepEqual(orbitProgress([]),{total:0,done:0,percent:0,fraction:0});
assert.deepEqual(orbitProgress([{completed:false},{completed:true}]),{total:2,done:1,percent:50,fraction:.5});
assert.equal(orbitProgress([{completed:true},{completed:true},{completed:false}]).percent,67);
assert.equal(orbitProgress([{completed:true}]).percent,100);
console.log('PASS: 4 Study Orbit progress assertions.');
