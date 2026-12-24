import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validRecord} from '../lib/career-records.ts';
const base={id:'12345678-1234-1234-1234-123456789abc',kind:'goal',title:'Learn accounting',detail:'Practice',done:false,due:'2027-01-01'};
test('valid profession-neutral record',()=>assert.equal(validRecord(base),true));
test('rejects malformed and oversized records',()=>{for(const v of [null,{...base,kind:'unknown'},{...base,title:' '},{...base,detail:'x'.repeat(8001)},{...base,done:'true'},{...base,id:'bad'}])assert.equal(validRecord(v),false);});
