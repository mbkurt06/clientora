const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const a=fs.readFileSync(path.resolve(__dirname,'../app.js'),'utf8');
const code=a.slice(a.indexOf('/* Document checklist dashboard metrics. */'),a.indexOf('/* End document checklist dashboard metrics. */'));
const p=new Function(code+'\nreturn {documentCounts,documentGroups,documentBucket}')();
const c1={id:'a',name:'A',documents:[{title:'WBS',status:'missing'},{title:'Requested',status:'requested'},{title:'Bank statements',status:'received'},{title:'Checked',status:'verified'}]},c2={id:'b',name:'B',documents:[{title:'ID',status:'received'}]},c3={id:'c',name:'C',documents:[]};
assert.equal(JSON.stringify(p.documentCounts([c1,c2,c3])),JSON.stringify({outstanding:2,review:2,verified:1,total:5}));
assert.equal(p.documentGroups([c1,c2,c3],'all').length,3);
assert.equal(p.documentGroups([c1,c2,c3],'outstanding').length,1);
assert.equal(p.documentGroups([c1,c2,c3],'review').length,2);
assert.equal(p.documentGroups([c1,c2,c3],'verified')[0].items[0].title,'Checked');
c1.documents[0].status='received';assert.equal(p.documentCounts([c1]).outstanding,1);assert.equal(p.documentCounts([c1]).review,2);
const clicks=[];const el=(tag,props,...children)=>({tag,props,children}),div=(cls,...children)=>el('div',{class:cls},...children),small=x=>el('small',{},x);
const buttons=new Function('el','div','small','t',code+'\nreturn documentMetricButtons')(el,div,small,x=>x)([c1,c2],k=>clicks.push(k));assert.equal(buttons.length,2);buttons[0].props.onclick();buttons[1].props.onclick();assert.equal(clicks.join(','),'outstanding,review');
assert(a.includes("documentMetricButtons(cs,openDocumentDashboard)"));assert(a.includes("documentMetricButtons([c],()=>openCustomerDocuments(c))"));assert(a.includes("documentMetricButtons([s],()=>{selected='documents';refresh()})"));assert(a.includes("else if(page==='documentStatus')content=documentDashboard()"));
console.log('PASS: document status buckets, customer aggregation, live counts and overview drill-down wiring');

const header=a.slice(a.indexOf('/* Shared customer heading'),a.indexOf('/* End shared customer heading. */'));
assert(header.includes("div('dashboard-metrics unified-overview-metrics customer-header-metrics'"));
assert(header.indexOf('customerHeaderMetrics(c),')<header.indexOf("el('nav',{class:'customer-section-nav'"));
assert(a.includes("heading.append(div('customer-page-body',liteCustomerContent(c)))"));
assert(!a.includes('function clientOverview('));
console.log('PASS: Lite document and overview metrics grouped before details');

const headerNodes=(tag,props,...children)=>({tag,props:props||{},children:children.filter(x=>x!=null),setAttribute(k,v){this.props[k]=v},classList:{add(){}}});
const deps={el:headerNodes,div:(cls,...x)=>headerNodes('div',{class:cls},...x),row:(...x)=>headerNodes('div',{},...x),small:x=>headerNodes('small',{},x),t:x=>x,b:(label,onclick,cls='')=>headerNodes('button',{onclick,class:cls},label),pill:x=>headerNodes('span',{},x),clientColorTitle:x=>headerNodes('h1',{},x.name),openItems:(c,k)=>c[k].filter(x=>!x.done&&x.status!=='done'),render:()=>{},navigate:()=>{},workspace:()=>{},customerWorkspaceButton:c=>headerNodes('button',{class:'customer-workspace-button'},'openSession'),issueHubCode:()=>{},applyTemplateForm:()=>{},editClient:()=>{},changeArchive:()=>{},stamp:()=>'',section:'files',filter:'all',path:[]};
const lite=a.slice(a.indexOf('/* Lite view helpers'),a.indexOf('/* Shared customer heading'));const build=new Function(...Object.keys(deps),code+'\n'+lite+'\n'+header+'\nreturn customerPageHeader')(...Object.values(deps));
const full={...c1,number:1,status:'active',tasks:[],notes:[],events:[],reminders:[],sites:[]};
const root=build(full);
assert.equal(root.children.find(n=>n.props.class?.includes('customer-header-metrics')).children.length,3);
assert.equal(root.children.find(n=>n.props.class==='customer-section-nav').children.find(n=>n.props['aria-current']==='page').children[0],'files');
assert.equal(root.children.find(n=>n.props.class==='customer-page-actions').children.filter(n=>n.props.class==='customer-workspace-button').length,1);
assert(!build({...full,archived:true}).children.find(n=>n.props.class==='customer-page-actions').children.some(n=>n.props.class==='customer-workspace-button'));
console.log('PASS: shared heading across sections, three Lite metrics, active navigation, shared workspace action, archive guard');

// The sticky title is a direct child of the same scroll-spanning wrapper as the page body.
const css=fs.readFileSync(path.resolve(__dirname,'../style.css'),'utf8');
assert(css.includes('.customer-page-scroll>.customer-title-row{position:sticky;top:var(--customer-title-top,0px)'));
assert(css.includes('.customer-page-scroll>.customer-page-body'));
const detailSource=a.slice(a.indexOf('function detailView(c){'),a.indexOf('function liteCustomerContent(c){'));
let calls=[],height=72;
class Observer{constructor(fn){this.fn=fn;calls.push(this)}observe(node){this.node=node}disconnect(){this.closed=true}}
const wrapper={classes:[],children:[],classList:{add(x){wrapper.classes.push(x)}},append(x){wrapper.children.push(x)}};
const stubPanel={panel:true},main={id:'customer'};
const buildSticky=new Function('isPanel','panelDetail','customerPageHeader','div','liteCustomerContent','ResizeObserver',detailSource+'\nreturn {detailView,updateCustomerTitleOffset}');
const desktop=buildSticky(false,()=>stubPanel,()=>wrapper,(cls,body)=>({cls,body}),c=>c,Observer);
assert.equal(desktop.detailView(main),wrapper);
assert(wrapper.classes.includes('customer-page-scroll'));
assert.equal(wrapper.children[0].cls,'customer-page-body');
assert.equal(wrapper.children[0].body,main);
const offsets=[],head={getBoundingClientRect:()=>({height})},title={style:{setProperty:(key,value)=>offsets.push([key,value])}};
desktop.updateCustomerTitleOffset(head,title);
assert.deepEqual(offsets.at(-1),['--customer-title-top','72px']);
height=113.2;calls[0].fn();assert.deepEqual(offsets.at(-1),['--customer-title-top','114px']);
desktop.updateCustomerTitleOffset(null,null);assert(calls[0].closed);
assert.equal(buildSticky(true,()=>stubPanel,()=>wrapper,()=>{},()=>{},Observer).detailView(main),stubPanel);
console.log('PASS: customer title sticky wrapper, responsive navigation offset and unchanged panel');
