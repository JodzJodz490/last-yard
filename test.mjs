import assert from 'node:assert';
import { collide, canSee, waveSize, HALF } from './logic.js';
assert.equal(collide({ x: 999, z: 0 }).x, HALF - 0.5);
assert.ok(Math.abs(collide({ x: 0, z: 0.5 }).z) >= 1.5);
assert.equal(canSee({ x: 0, z: -5 }, { x: 0, z: 5 }), false);
assert.equal(canSee({ x: -5, z: -20 }, { x: 5, z: -20 }), true);
assert.ok(waveSize(2, 4) > waveSize(2, 1));
console.log('ok');
