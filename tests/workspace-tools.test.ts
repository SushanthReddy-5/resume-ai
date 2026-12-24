import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resumeText,escapeMarkup,statusSummary,parseFeedback} from '../lib/workspace-tools.ts';
test('resume omits empty sections',()=>assert.equal(resumeText({Name:'Alex',Contact:'',Summary:'',Experience:'',Education:'',Skills:'Accounting',Projects:'',Certifications:''}),'Alex\n\nSKILLS\nAccounting'));
test('markup escaping',()=>assert.equal(escapeMarkup('<&>'),'&lt;&amp;&gt;'));
test('status counts',()=>assert.equal(statusSummary([{status:'Offer'}]).Offer,1));
test('score validation',()=>{assert.equal(parseFeedback('{"score":101,"feedback":"x"}'),null);assert.deepEqual(parseFeedback('{"score":80,"feedback":"Clear"}'),{score:80,feedback:'Clear'});});
