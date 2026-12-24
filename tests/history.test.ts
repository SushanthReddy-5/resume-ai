import {test} from 'node:test';
import assert from 'node:assert/strict';
import {monthlyHistory} from '../lib/history.ts';
test('monthly history counts actual transitions, not inferred outcomes',()=>{
 const rows=monthlyHistory([{application_id:'a',status:'Applied',occurred_at:'2026-12-01'},{application_id:'a',status:'Interview',occurred_at:'2027-01-01'},{application_id:'a',status:'unknown',occurred_at:'2027-01-01'}]);
 assert.equal(rows[0][0],'2027-01');assert.equal(rows[0][1].Interview,1);assert.equal(rows[0][1].Offer,0);assert.equal(rows[1][1].Applied,1);
});
