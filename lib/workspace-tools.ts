export const resumeSections = ['Name','Contact','Summary','Experience','Education','Skills','Projects','Certifications'] as const;
export type ResumeFields = Record<typeof resumeSections[number],string>;
export function resumeText(fields: ResumeFields) { return resumeSections.filter(k=>fields[k].trim()).map(k=>k==='Name'||k==='Contact'?fields[k].trim():`${k.toUpperCase()}\n${fields[k].trim()}`).join('\n\n'); }
export function escapeMarkup(s:string){return s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]||c));}
export function statusSummary(items: {status:string}[]) {const counts=Object.fromEntries(['Saved','Applied','Interview','Rejected','Offer'].map(s=>[s,items.filter(x=>x.status===s).length]));return counts;}
export function parseFeedback(text:string): {score:number;feedback:string}|null {try{const v=JSON.parse(text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));return typeof v.score==='number'&&Number.isInteger(v.score)&&v.score>=0&&v.score<=100&&typeof v.feedback==='string'&&v.feedback.trim()&&v.feedback.length<=4000?{score:v.score,feedback:v.feedback}:null;}catch{return null;}}
