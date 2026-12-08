(function (global) {
  'use strict';
  const COLORS = ['#147d8d', '#c47827', '#7958a1', '#718392', '#327b59', '#b15172', '#3857a2', '#8b7537'];
  const NODE_COLORS = {decision:'#2563EB',chance:'#B45309',terminal:'#15803D',markov:'#7C3AED'};
  const DASHES = ['', '8 4', '3 3', '10 3 2 3', '12 4', '2 4'];
  const INK = '#142b3c', MUTED = '#597080', GRID = '#e1e9ed';
  let serial = 0;
  function esc(value) { return String(value == null ? '' : value).replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s])); }
  function finite(value) { return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)); }
  function num(value, digits=3) { return finite(value) ? Number(value).toLocaleString(undefined, {maximumFractionDigits:digits}) : '—'; }
  function short(value) {
    if (!finite(value)) return '—';
    const x=Number(value), a=Math.abs(x);
    if(a>0&&a<1e-6)return x.toExponential(1);
    const digits=a>0&&a<1?Math.max(3,Math.min(8,1-Math.floor(Math.log10(a)))):a===0?0:1;
    return a>=1e6 ? (x/1e6).toFixed(a>=1e7 ? 0 : 1).replace(/\.0$/,'')+'m' : a>=10000 ? (x/1000).toFixed(a>=1e5 ? 0 : 1).replace(/\.0$/,'')+'k' : num(x,digits);
  }
  function outcome(project) { return global.ModelEngine?.outcomeLabel ? global.ModelEngine.outcomeLabel(project) : project.settings.outcome === 'custom' ? String(project.settings.outcomeLabel || 'Outcome') : project.settings.outcome === 'qalys' ? 'QALYs' : 'Life-years'; }
  function outcomeUnit(project) { return global.ModelEngine?.outcomeUnit ? global.ModelEngine.outcomeUnit(project) : project.settings.outcome === 'custom' ? String(project.settings.outcomeUnit || 'outcome unit') : project.settings.outcome === 'qalys' ? 'QALY' : 'life-year'; }
  function currency(project) { return project.settings.currency || 'USD'; }
  function money(project, value) {
    if (!finite(value)) return '—';
    try { return new Intl.NumberFormat(undefined,{style:'currency',currency:currency(project),maximumFractionDigits:2}).format(Number(value)); }
    catch (_) { return num(value,2)+' '+(currency(project)==='Cost units'?'cost units':currency(project)); }
  }
  function domain(values, zero=false, padding=.08) {
    const valid=values.filter(finite).map(Number);
    let lo=valid.length?Math.min(...valid):0, hi=valid.length?Math.max(...valid):1;
    if (zero) { lo=Math.min(0,lo); hi=Math.max(0,hi); }
    if (lo===hi) { const d=Math.max(Math.abs(lo)*.1,1); lo-=d;hi+=d; }
    const span=hi-lo;
    return [lo-padding*span,hi+padding*span];
  }
  function ticks(lo,hi,n=5) {
    const raw=(hi-lo)/n;if(!(raw>0)||!Number.isFinite(raw))return [lo];
    const magnitude=Math.pow(10,Math.floor(Math.log10(raw))),fraction=raw/magnitude;
    const step=(fraction<=1?1:fraction<=2?2:fraction<=2.5?2.5:fraction<=5?5:10)*magnitude;
    const start=Math.ceil(lo/step)*step,values=[];
    for(let v=start;v<=hi+step*1e-8&&values.length<20;v+=step)values.push(Math.abs(v)<step*1e-8?0:v);
    return values.length?values:[lo,hi];
  }
  function svgStart(id,title,width,height,description='',role='img') {
    return `<svg id="${esc(id)}" xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="${role}" aria-labelledby="${esc(id)}-title ${esc(id)}-desc" style="display:block;width:100%;height:auto;font-family:system-ui,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;background:#fff"><title id="${esc(id)}-title">${esc(title)}</title><desc id="${esc(id)}-desc">${esc(description||title)}</desc><rect x="0" y="0" width="${width}" height="${height}" fill="#fff"/>`;
  }
  function text(x,y,label,attrs='') { return `<text x="${x}" y="${y}" ${/\bfill=/.test(attrs)?'':`fill="${INK}"`} ${/\bfont-size=/.test(attrs)?'':'font-size="11"'} ${attrs}>${esc(label)}</text>`; }
  function plotFrame(id,title,{xDomain,yDomain,xLabel,yLabel,xFormat=short,yFormat=short,xTicks,description,width=700,height=390,bottom=72}) {
    const box={left:78,right:width-25,top:24,bottom:height-bottom};
    const X=v=>box.left+(Number(v)-xDomain[0])/(xDomain[1]-xDomain[0])*(box.right-box.left);
    const Y=v=>box.bottom-(Number(v)-yDomain[0])/(yDomain[1]-yDomain[0])*(box.bottom-box.top);
    let html=svgStart(id,title,width,height,description||`${xLabel}; ${yLabel}.`);
    html+=`<defs><clipPath id="${id}-clip"><rect x="${box.left}" y="${box.top}" width="${box.right-box.left}" height="${box.bottom-box.top}"/></clipPath></defs>`;
    const yt=ticks(yDomain[0],yDomain[1]), xt=xTicks||ticks(xDomain[0],xDomain[1]);
    function distinctLabels(values, format) {
      if (new Set(values.map(v=>format(v))).size===values.length) return format;
      for (let digits=1;digits<=15;digits++) {
        const label=v=>num(v,digits);
        if (new Set(values.map(label)).size===values.length) return label;
      }
      return v=>String(v);
    }
    yFormat=distinctLabels(yt,yFormat); xFormat=distinctLabels(xt,xFormat);
    yt.forEach(v=>{html+=`<line x1="${box.left}" y1="${Y(v)}" x2="${box.right}" y2="${Y(v)}" stroke="${GRID}"/>`+text(box.left-10,Y(v)+4,yFormat(v),'text-anchor="end" fill="'+MUTED+'"');});
    xt.forEach(v=>{html+=text(X(v),box.bottom+22,xFormat(v),'text-anchor="middle" fill="'+MUTED+'"');});
    html+=`<path d="M${box.left},${box.top} V${box.bottom} H${box.right}" fill="none" stroke="#8296a1"/>`;
    html+=text((box.left+box.right)/2,box.bottom+46,xLabel,'text-anchor="middle" font-weight="600"');
    html+=`<text transform="translate(19 ${(box.top+box.bottom)/2}) rotate(-90)" text-anchor="middle" fill="${INK}" font-size="11" font-weight="600">${esc(yLabel)}</text>`;
    return {html,X,Y,box,width,height};
  }
  function legend(series, y, width=700) {
    let html=''; const cols=Math.min(3,Math.max(1,series.length)), colWidth=(width-95)/cols;
    series.forEach((s,i)=>{
      const x=78+(i%cols)*colWidth, yy=y+Math.floor(i/cols)*20;
      html+=`<line x1="${x}" y1="${yy}" x2="${x+22}" y2="${yy}" stroke="${s.color||COLORS[i%COLORS.length]}" stroke-width="3" ${s.dash?`stroke-dasharray="${s.dash}"`:''}/>`;
      html+=text(x+29,yy+4,String(s.name).length>26?String(s.name).slice(0,24)+'…':s.name,'font-size="10"');
    }); return html;
  }
  function lineChart(title,series,options={}) {
    const id='ml-chart-'+(++serial), rows=Math.ceil(series.length/3), extra=Math.max(0,rows-1)*20;
    const all=series.flatMap(s=>s.points||[]).filter(p=>finite(p.x)&&finite(p.y));
    const xd=options.xDomain||domain(all.map(p=>p.x),false,0), yd=options.yDomain||domain(all.map(p=>p.y),!!options.zeroY);
    const f=plotFrame(id,title,{...options,xDomain:xd,yDomain:yd,height:390+extra,bottom:95+extra});
    let html=f.html;
    if(options.zeroLine && yd[0]<=0 && yd[1]>=0) html+=`<line x1="${f.box.left}" y1="${f.Y(0)}" x2="${f.box.right}" y2="${f.Y(0)}" stroke="#5c727e" stroke-width="1.4"/>`;
    html+=`<g clip-path="url(#${id}-clip)">`;
    series.forEach((s,i)=>{
      let d='',open=false;
      (s.points||[]).forEach(p=>{if(finite(p.x)&&finite(p.y)){d+=(open?'L':'M')+f.X(p.x).toFixed(2)+','+f.Y(p.y).toFixed(2);open=true;}else open=false;});
      html+=`<path d="${d}" fill="none" stroke="${s.color||COLORS[i%COLORS.length]}" stroke-width="2.7" ${s.dash?`stroke-dasharray="${s.dash}"`:''}/>`;
      if((s.points||[]).length===1){const p=s.points[0];html+=`<circle cx="${f.X(p.x)}" cy="${f.Y(p.y)}" r="4" fill="${s.color||COLORS[i%COLORS.length]}"/>`;}
    });
    html+='</g>'+legend(series,f.height-28-extra)+ '</svg>';
    return card(title,html,id,options.note||'');
  }
  function card(title,svg,id,note='') {
    return `<section class="chart-card"><div class="chart-toolbar"><h3>${esc(title)}</h3><button type="button" class="small-button" data-download-svg="${esc(id)}" aria-label="Download ${esc(title)} as SVG" title="Download this chart as an SVG image">SVG ↓</button></div>${svg}${note?`<p class="chart-note">${esc(note)}</p>`:''}</section>`;
  }
  function table(title,rows,columns,{limit=200,open=false,note=''}={}) {
    const shown=rows.slice(0,limit), body=shown.map(row=>'<tr>'+columns.map(c=>`<td>${esc(c.format?c.format(row[c.key],row):row[c.key])}</td>`).join('')+'</tr>').join('');
    return `<details class="results-table" ${open?'open':''}><summary>${esc(title)} <span class="muted">(${rows.length} ${rows.length===1?'row':'rows'})</span></summary>${note?`<p class="chart-note">${esc(note)}</p>`:''}<div class="table-scroll"><table class="data-table"><thead><tr>${columns.map(c=>`<th scope="col">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${body||`<tr><td colspan="${columns.length}">No rows available.</td></tr>`}</tbody></table></div>${rows.length>limit?`<p class="chart-note">Showing the first ${limit} rows. CSV export contains the complete table.</p>`:''}</details>`;
  }
  function messages(result) {
    if(!result) return '';
    let out='';
    if(result.errors && result.errors.length)out+=`<div class="analysis-errors" role="alert"><strong>Review these model inputs</strong><ul>${result.errors.map(s=>`<li>${esc(s)}</li>`).join('')}</ul></div>`;
    if(result.warnings && result.warnings.length)out+=`<details class="analysis-warnings"><summary>${result.warnings.length} model note${result.warnings.length===1?'':'s'}</summary><ul>${result.warnings.map(s=>`<li>${esc(s)}</li>`).join('')}</ul></details>`;
    return out;
  }
  function exportedChart(svg) {
    const copy = svg.cloneNode(true), ns = 'http://www.w3.org/2000/svg';
    const width = Number(svg.getAttribute('width')), height = Number(svg.getAttribute('height'));
    const title = svg.querySelector('title')?.textContent || 'Model chart';
    const lineLength=Math.max(20,Math.floor((width-48)/10));
    const lines=[''];
    for(const word of title.split(/\s+/)){
      const i=lines.length-1, joined=lines[i]+' '+word;
      if(lines[i] && joined.length>lineLength)lines.push(word);
      else lines[i]=joined.trim();
    }
    const caption=svg.closest('.patient-chart-grid .chart-card')?.querySelector('.chart-note')?.textContent || '';
    const titleHeight=42+(lines.length-1)*21+(caption?20:0);
    if(caption)copy.querySelector('desc').textContent+=' '+caption;
    const group = document.createElementNS(ns,'g');
    group.setAttribute('transform','translate(0 '+titleHeight+')');
    Array.from(copy.children).forEach(child => {
      if (child.localName !== 'title' && child.localName !== 'desc') group.appendChild(child);
    });
    const bg = document.createElementNS(ns,'rect');
    bg.setAttribute('width',String(width)); bg.setAttribute('height',String(height+titleHeight)); bg.setAttribute('fill','#fff');
    const heading = document.createElementNS(ns,'text');
    heading.setAttribute('x','24'); heading.setAttribute('y','29'); heading.setAttribute('font-size','16');
    heading.setAttribute('font-weight','600'); heading.setAttribute('fill',INK);
    lines.forEach((line,i)=>{
      const tspan=document.createElementNS(ns,'tspan');
      tspan.setAttribute('x','24');tspan.setAttribute('y',String(29+i*21));tspan.textContent=line;
      if(line.length>lineLength){tspan.setAttribute('textLength',String(width-48));tspan.setAttribute('lengthAdjust','spacingAndGlyphs');}
      heading.appendChild(tspan);
    });
    copy.appendChild(bg); copy.appendChild(group); copy.appendChild(heading);
    if(caption){
      const note=document.createElementNS(ns,'text');
      note.setAttribute('x','24');note.setAttribute('y',String(titleHeight-10));
      note.setAttribute('font-size','12');note.setAttribute('fill',MUTED);note.textContent=caption;
      copy.appendChild(note);
    }
    copy.setAttribute('height',String(height+titleHeight)); copy.setAttribute('viewBox',`0 0 ${width} ${height+titleHeight}`);
    const stem = title.replace(/[^\p{L}\p{N}_-]+/gu,'_').replace(/^_+|_+$/g,'').slice(0,120) || 'model-chart';
    return {filename:stem+'.svg', text:new XMLSerializer().serializeToString(copy)};
  }
  function downloadFile(blob, filename) {
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = filename;
    document.body.appendChild(link);
    try { link.click(); }
    finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url),1000); }
  }
  function connectDownloads(container) {
    container.querySelectorAll('.diagram-scroll').forEach(view=>{
      const toolbar=view.previousElementSibling;
      const drawing=view.firstElementChild;
      if(!toolbar?.classList.contains('chart-toolbar')||!drawing||toolbar.querySelector('[data-diagram-scale]'))return;
      const originalWidth=Number(drawing.querySelector('svg')?.getAttribute('width'));
      if(!originalWidth)return;
      const label=document.createElement('label');
      label.className='diagram-scale';
      label.textContent='Diagram size ';
      const select=document.createElement('select');
      select.dataset.diagramScale='1';
      select.innerHTML='<option value="fit">Fit width</option><option value="1" selected>100%</option><option value="1.25">125%</option><option value="1.5">150%</option>';
      select.addEventListener('change',()=>{
        drawing.style.width=select.value==='fit'?'100%':originalWidth*Number(select.value)+'px';
        drawing.style.minWidth=select.value==='fit'?'0':drawing.style.width;
      });
      label.appendChild(select);
      toolbar.insertBefore(label,toolbar.querySelector('[data-download-svg]'));
    });
    container.querySelectorAll('[data-download-svg]').forEach(button=>{if(button.dataset.downloadBound)return;button.dataset.downloadBound='1';button.addEventListener('click',()=>{
      const svg=container.querySelector('#'+button.dataset.downloadSvg); if(!svg)return;
      const chart = exportedChart(svg);
      downloadFile(new Blob([chart.text],{type:'image/svg+xml;charset=utf-8'}),chart.filename);
    });});
  }
  function ceaPlot(project,result) {
    const id='ml-chart-'+(++serial), results=result.results||[], xLabel=`${outcome(project)} per person`, yLabel=`Cost per person (${currency(project)})`;
    const xd=domain(results.map(r=>r.effect),false,.25),yd=domain(results.map(r=>r.cost),false,.25), extra=Math.max(0,Math.ceil(results.length/3)-1)*20;
    const f=plotFrame(id,'Cost-effectiveness comparison',{xDomain:xd,yDomain:yd,xLabel,yLabel,height:410+extra,bottom:110+extra});
    let html=f.html;
    const frontier=result.frontier?.points||[];
    if(frontier.length>1)html+=`<path d="${frontier.map((r,i)=>(i?'L':'M')+f.X(r.effect)+','+f.Y(r.cost)).join(' ')}" fill="none" stroke="#8a9da7" stroke-width="1.8" stroke-dasharray="4 4"><title>Efficient frontier</title></path>`;
    results.forEach((r,i)=>{
      const x=f.X(r.effect), y=f.Y(r.cost);
      html+=`<circle cx="${x}" cy="${y}" r="7" fill="${COLORS[i%COLORS.length]}" stroke="#fff" stroke-width="2"><title>${esc(r.name)}: ${esc(num(r.effect,4))} ${esc(outcome(project))}, ${esc(money(project,r.cost))}</title></circle>`;
      const yOffset=i%2===0?20:-15;
      html+=text(x,y+yOffset,`${num(r.effect,3)}; ${short(r.cost)}`,'text-anchor="middle" font-size="10"');
    });
    html+=legend(results.map((r,i)=>({name:r.name,color:COLORS[i%COLORS.length]})),f.height-28-extra)+'</svg>';
    return card('Cost-effectiveness comparison',html,id,'Each point is a strategy. Effectiveness increases to the right; cost increases upward. Values are per initial person. The dashed line connects the efficient frontier when more than one strategy is on it.');
  }
  function cohortClock(settings) {
    const length = Number(settings.cycleLength);
    const integral = value => Math.abs(value-Math.round(value)) < 1e-8;
    let unit = settings.studentCycleUnit;
    if (!['years','months','weeks'].includes(unit)) {
      unit = integral(length) ? 'years' : integral(length*12) ? 'months' : integral(length*52) ? 'weeks' : 'years';
    }
    return {unit, scale:{years:1,months:12,weeks:52}[unit]};
  }
  function stackedCohort(project,result,options={}) {
    const id='ml-chart-'+(++serial), states=project.states, trace=result.trace||[], cohort=finite(project.settings.cohort)?Math.max(0,Number(project.settings.cohort)):1;
    const extra=Math.max(0,Math.ceil(states.length/3)-1)*20;
    const clock=cohortClock(project.settings), horizon=trace.length ? Number(trace[trace.length-1].time)*clock.scale : 0;
    const title=options.title||result.name+' - cohort membership';
    const times=trace.map(row=>Number(row.time)*clock.scale);
    const tickTimes=times.filter((time,i)=>i%Math.max(1,Math.ceil((times.length-1)/6))===0||i===times.length-1);
    // Short traces show only measured cycle boundaries. Avoid implying a linear change during a single cycle.
    const asBars=options.patientCounts && trace.length<=12;
    const padding=asBars ? (horizon||1)/Math.max(1,trace.length-1)*.48 : 0;
    const f=plotFrame(id,title,{xDomain:[-padding,(horizon||1)+padding],xTicks:tickTimes,xFormat:v=>num(v,4),yDomain:[0,Math.max(1,cohort)],xLabel:'Elapsed '+clock.unit+' (cycle boundary)',yLabel:'Expected people in each state',height:390+extra,bottom:95+extra});
    let html=f.html,base=trace.map(()=>0);
    states.forEach((state,i)=>{
      const color=options.stateColors?.get(state.name)||COLORS[i%COLORS.length];
      const top=trace.map((r,j)=>base[j]+Number(r.states[state.id]||0)*cohort);
      if(asBars){
        const width=Math.min(88,(f.box.right-f.box.left)/Math.max(1,trace.length)*.64);
        trace.forEach((row,j)=>{
          const count=Number(row.states[state.id]||0)*cohort;
          if(count>0)html+=`<rect x="${f.X(times[j])-width/2}" y="${f.Y(top[j])}" width="${width}" height="${Math.max(0,f.Y(base[j])-f.Y(top[j]))}" fill="${color}"><title>${esc(state.name)}: ${esc(num(count,6))} at ${esc(num(times[j],4))} ${clock.unit}</title></rect>`;
        });
      }else if(trace.length){let d='M'+f.X(times[0])+','+f.Y(top[0]);trace.slice(1).forEach((r,j)=>d+='L'+f.X(times[j+1])+','+f.Y(top[j+1]));for(let j=trace.length-1;j>=0;j--)d+='L'+f.X(times[j])+','+f.Y(base[j]);d+='Z';html+=`<path d="${d}" fill="${color}" fill-opacity=".88" stroke="white" stroke-width=".5"/>`;}
      base=top;
    });
    html+=legend(states.map((s,i)=>({name:s.name,color:options.stateColors?.get(s.name)||COLORS[i%COLORS.length]})),f.height-28-extra)+'</svg>';
    return card(title,html,id,options.patientCounts ? options.note||'' : `Includes everyone in the starting cohort of ${num(cohort,0)}, including absorbing death states. Fractional counts are expected in a cohort model.`);
  }
  function hasPatientCounts(project) {
    function hasCohort(node) {
      return !!node && (node.type==='markov' || node.children?.some(hasCohort));
    }
    return project.type==='markov' || !!project.strategies?.some(strategy=>hasCohort(strategy.tree));
  }
  function patientSeries(project,results) {
    if(project.type==='markov')return results.map(result=>({project,result,name:result.name}));
    const strategies=new Map(project.strategies.map(strategy=>[strategy.id,strategy]));
    return results.flatMap(result=>{
      const root=strategies.get(result.id)?.tree;
      return (result.embeddedMarkov||[]).map(entry=>{
        const settings={...entry.model.settings,cohort:Number(project.settings.cohort)*entry.probability};
        const nested=root?.id!==entry.nodeId;
        const name=nested ? result.name+' / '+entry.path : result.name;
        return {project:{...entry.model,settings},result:entry.result,name,entryTime:entry.startTime,
          branch:nested || entry.startTime>0,reach:entry.probability,startingSize:Number(project.settings.cohort)};
      });
    });
  }
  function patientPanel(series) {
    const stateColors=new Map();
    for(const item of series)for(const state of item.project.states){
      if(!stateColors.has(state.name))stateColors.set(state.name,COLORS[stateColors.size%COLORS.length]);
    }
    const charts=series.map(item=>{
      const note=item.branch ? 'Expected entrants: '+num(item.project.settings.cohort,8)+' of '+num(item.startingSize,8)+' ('+num(item.reach*100,8)+'%). Entry year: '+num(item.entryTime,6)+'.' : '';
      return stackedCohort(item.project,item.result,{patientCounts:true,stateColors,title:item.name+' — patient counts',note});
    }).join('');
    const download=series.length>1 ? `<button class="btn" type="button" data-download-patient-charts>${series.length===2?'Download both charts':'Download all charts'} (ZIP)</button>` : '';
    const note=series.some(item=>item.branch)
      ? 'Each chart starts when patients enter the named cohort. The entry count is the starting population multiplied by the probability of reaching that branch.'
      : 'Fractional patient counts are expected averages for the starting population.';
    const costNote=series.some(item=>item.entryTime!==undefined)
      ? 'Costs and QALYs are discounted to cohort entry. Cohort totals use the expected number entering the branch and include only the Markov process.'
      : 'Costs and QALYs are discounted to the start of the model. Cohort totals equal the per-entrant amounts multiplied by the starting population.';
    return `<div class="patient-counts"><div class="patient-counts-heading"><h2>Patients in each state</h2>${download}</div>
      <p class="chart-note">${note}</p><p role="status" data-patient-download-status hidden></p>
      <div class="patient-chart-grid">${charts}</div><h3>Patients, costs and utility by cycle</h3>
      <p class="chart-note">Cycle 0 shows the starting patients and any one-off entry cost. No time has passed, so QALYs are zero and a dash marks mean utility. Later rows show counts at the end of the cycle and rewards earned during it.</p>
      <p class="chart-note">Mean utility is the undiscounted average across all entrants, with zero utility for death. It uses the model’s start, end or half-cycle timing. ${costNote}</p>
      <div data-patient-tables></div></div>`;
  }
  const PATIENT_PAGE_SIZE=12;
  function cycleEconomics(result,cycle,cohort) {
    const reward=cycle ? result.rewards[cycle-1] : null;
    const discountedCostPerEntrant=reward ? reward.cost : result.initialCost;
    const discountedQalysPerEntrant=reward ? reward.qalys : 0;
    return {
      meanUtility:reward ? reward.undiscountedQalys/result.trace[1].time : null,
      discountedCostPerEntrant,discountedQalysPerEntrant,
      discountedCohortCost:discountedCostPerEntrant*cohort,
      discountedCohortQalys:discountedQalysPerEntrant*cohort
    };
  }
  function patientTable(item,offset,index) {
    const {project,result,name}=item, clock=cohortClock(project.settings);
    const trace=result.trace, page=trace.slice(offset,offset+PATIENT_PAGE_SIZE),cohort=Number(project.settings.cohort);
    const rows=page.map(row=>{
      const values=project.states.map(state=>`<td>${num(Number(row.states[state.id])*cohort,8)}</td>`).join('');
      const metrics=cycleEconomics(result,row.cycle,cohort);
      return `<tr><th scope="row">${num(row.cycle,0)}</th><td>${num(row.time*clock.scale,6)}</td>${values}<td>${num(metrics.meanUtility,8)}</td><td>${num(metrics.discountedCostPerEntrant,6)}</td><td>${num(metrics.discountedQalysPerEntrant,8)}</td><td>${num(metrics.discountedCohortCost,4)}</td><td>${num(metrics.discountedCohortQalys,8)}</td></tr>`;
    }).join('');
    let paging='';
    if(trace.length>PATIENT_PAGE_SIZE) {
      paging=`<div class="patient-page-nav"><button type="button" data-patient-page="${index}" data-offset="${offset-PATIENT_PAGE_SIZE}" aria-label="Previous cycles for ${esc(name)}" ${offset===0?'disabled':''}>Previous</button><span>Cycles ${num(page[0].cycle,0)}–${num(page[page.length-1].cycle,0)} of ${num(trace[trace.length-1].cycle,0)}</span><button type="button" data-patient-page="${index}" data-offset="${offset+PATIENT_PAGE_SIZE}" aria-label="Next cycles for ${esc(name)}" ${offset+PATIENT_PAGE_SIZE>=trace.length?'disabled':''}>Next</button></div>`;
    }
    const timeLabel=clock.unit[0].toUpperCase()+clock.unit.slice(1);
    const timeHeading=item.branch ? timeLabel+' since entry' : timeLabel;
    const cur=esc(currency(project));
    return `<div class="table-scroll"><table class="data-table patient-count-table"><caption>${esc(name)}</caption><thead><tr><th scope="col">Cycle</th><th scope="col">${timeHeading}</th>${project.states.map(s=>'<th scope="col">'+esc(s.name)+'</th>').join('')}<th scope="col">Mean utility</th><th scope="col">Cost per entrant (${cur})</th><th scope="col">QALYs per entrant</th><th scope="col">Cohort cost (${cur})</th><th scope="col">Cohort QALYs</th></tr></thead><tbody>${rows}</tbody></table></div>${paging}`;
  }
  function bindPatientPanel(container,series) {
    const panel=container.querySelector('.patient-counts');
    if(!panel)return;
    const tables=panel.querySelector('[data-patient-tables]');
    tables.innerHTML=series.map((item,i)=>'<section data-patient-table="'+i+'">'+patientTable(item,0,i)+'</section>').join('');
    tables.addEventListener('click',event=>{
      const button=event.target.closest('[data-patient-page]');
      if(!button || button.disabled)return;
      const index=Number(button.dataset.patientPage),section=button.closest('[data-patient-table]');
      const offset=Number(button.dataset.offset);
      section.innerHTML=patientTable(series[index],offset,index);
      const buttons=Array.from(section.querySelectorAll('[data-patient-page]')).filter(control=>!control.disabled);
      (buttons.find(control=>control.getAttribute('aria-label')===button.getAttribute('aria-label'))||buttons[0])?.focus();
    });
    const button=panel.querySelector('[data-download-patient-charts]');
    button?.addEventListener('click',async()=>{
      const status=panel.querySelector('[data-patient-download-status]');
      button.disabled=true;status.hidden=true;
      try {
        const zip=new global.JSZip();
        panel.querySelectorAll('.patient-chart-grid svg').forEach((svg,i)=>{
          const chart=exportedChart(svg);
          zip.file(String(i+1).padStart(2,'0')+'_'+chart.filename,chart.text);
        });
        const data=await zip.generateAsync({type:'uint8array'});
        downloadFile(new Blob([data],{type:'application/zip'}),'cohort-charts.zip');
      } catch(error) {
        status.textContent='Chart download failed. '+error.message;status.hidden=false;
      } finally {button.disabled=false;}
    });
  }
  function barChart(project,result,key,title,yLabel) {
    const id='ml-chart-'+(++serial), list=result.results, yd=domain(list.map(r=>r[key]),true,.12),extra=Math.max(0,Math.ceil(list.length/3)-1)*20;
    const f=plotFrame(id,title,{xDomain:[-.5,Math.max(.5,list.length-.5)],yDomain:yd,xTicks:list.map((_,i)=>i),xFormat:i=>String(i+1),xLabel:'Strategy number',yLabel,height:390+extra,bottom:105+extra});
    let html=f.html;const bw=Math.min(85,(f.box.right-f.box.left)/list.length*.55);
    list.forEach((r,i)=>{const y=f.Y(r[key]),y0=f.Y(0);html+=`<rect x="${f.X(i)-bw/2}" y="${Math.min(y,y0)}" width="${bw}" height="${Math.abs(y-y0)}" fill="${COLORS[i%COLORS.length]}"><title>${esc(r.name)}: ${esc(num(r[key],4))}</title></rect>`+text(f.X(i),y-8,num(r[key],3),'text-anchor="middle"');});
    html+=legend(list.map((r,i)=>({name:(i+1)+'. '+r.name,color:COLORS[i%COLORS.length]})),f.height-22-extra)+'</svg>';
    return card(title,html,id,'Expected discounted outcomes per initial person.');
  }
  function nmbPlot(project,result) {
    const wtp=Math.max(0,Number(result.settings?.wtp??project.settings.wtp)||0), points=51;
    let values;
    const internalChoices=project.type==='tree' && project.strategies.some(s=>containsDecision(s.tree));
    const breakpoints=(result.frontier?.points||[]).map(r=>r.incrementalICER).filter(v=>finite(v)&&v>0);
    const max=wtp>0?Math.max(wtp*2,1):!internalChoices&&breakpoints.length?Math.max(1,...breakpoints)*1.25:1;
    if(internalChoices&&global.ModelEngine && typeof global.ModelEngine.nmbCurve==='function') {
      const curve=global.ModelEngine.nmbCurve(project,{wtpMax:max,points,parameters:result.parameters,comparatorId:result.comparatorId});
      if(curve.valid)values=curve.rows;
    }
    if(!internalChoices)values=Array.from({length:points},(_,i)=>({wtp:max*i/(points-1),values:Object.fromEntries(result.results.map(r=>[r.id,max*i/(points-1)*r.effect-r.cost]))}));
    if(!values)return '<div class="chart-note">The net-benefit curve could not be evaluated for these inputs.</div>';
    return lineChart('Net monetary benefit',result.results.map((r,i)=>({name:r.name,color:COLORS[i%COLORS.length],dash:DASHES[i%DASHES.length],points:values.map(v=>({x:v.wtp,y:v.values[r.id]}))})),{xLabel:`Willingness to pay (${currency(project)} per ${outcomeUnit(project)})`,yLabel:`NMB per person (${currency(project)})`,zeroLine:true,note:'Read upward at a given threshold. The highest line identifies the strategy with the greatest net monetary benefit. '+(internalChoices?'Internal decision choices are re-evaluated at each threshold.': 'A crossing marks a threshold at which two strategies have equal net monetary benefit.')});
  }
  function flattenRow(row,prefix='',out={}) {
    Object.entries(row||{}).forEach(([key,value])=>{
      const name=prefix?prefix+'.'+key:key;
      if(Array.isArray(value)&&value.every(v=>v===null||typeof v!=='object'))out[name]=value.join('; ');
      else if(value&&typeof value==='object')flattenRow(value,name,out);
      else out[name]=value;
    });return out;
  }
  function frontierStatus(row,result) {
    if(row.dominatedBy?.length)return 'Strongly dominated';
    if(row.extendedDominated)return 'Extendedly dominated';
    if(result.frontier?.points?.some(p=>p.id===row.id))return 'Efficient frontier';
    return 'Equivalent outcome';
  }
  function periodRows(r) {
    const initial = Number(r.initialCost ?? 0);
    return [{cycle:0,time:0,cost:initial,effect:0,cumulativeCost:initial,cumulativeEffect:0}, ...r.rewards];
  }
  function resultPanelTabs(panels, container) {
    const group = 'ml-result-' + (++serial);
    const button = (p,i) => `<button type="button" role="tab" id="${group}-tab-${i}" aria-controls="${group}-panel-${i}" aria-selected="${i===0}" tabindex="${i===0?0:-1}">${esc(p.label)}</button>`;
    const panel = (p,i) => `<section class="result-view" role="tabpanel" tabindex="0" aria-labelledby="${group}-tab-${i}" id="${group}-panel-${i}" ${p.economic?'data-economic-panel':''} ${i?'hidden':''}>${p.html}</section>`;
    container.innerHTML = `<div class="result-view-tabs" role="tablist" aria-label="Result views">${panels.map(button).join('')}</div>` + panels.map(panel).join('');
    const tabs = Array.from(container.querySelectorAll('.result-view-tabs [role="tab"]'));
    const views = Array.from(container.querySelectorAll('.result-view'));
    const activate = index => tabs.forEach((tab,i) => {
      const selected = i === index;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      views[i].hidden = !selected;
    });
    tabs.forEach((tab,i) => {
      tab.addEventListener('click', () => activate(i));
      tab.addEventListener('keydown', e => {
        const index = {Home:0,End:tabs.length-1,ArrowLeft:(i+tabs.length-1)%tabs.length,ArrowRight:(i+1)%tabs.length}[e.key];
        if (index === undefined) return;
        e.preventDefault(); activate(index); tabs[index].focus();
      });
    });
  }
  function cycleExplorer(project, results, entryTime) {
    const scoped = entryTime !== undefined;
    const denominator = scoped ? 'per entrant' : 'per initial person';
    const trace=results[0].trace, cycles=trace.length-1, years=trace[cycles].time, dt=trace[1].time;
    const timing = {start:'start-of-cycle occupancy',end:'end-of-cycle occupancy',half:'the average of start and end occupancy'}[project.settings.timing??'end'];
    return `<section class="cycle-explorer"><h3>Inspect a cycle</h3><p class="chart-note">${num(years,4)}-year horizon · ${cycles} ${cycles===1?'cycle':'cycles'} of ${num(dt,4)} ${dt===1?'year':'years'} · state rewards use ${esc(timing)}. Costs are discounted at ${num(100*project.settings.discountCost,3)}% and outcomes at ${num(100*project.settings.discountEffect,3)}% per year.</p>
      <div class="cycle-controls">${results.length>1?`<label>Strategy<select data-cycle-strategy>${results.map((r,i)=>`<option value="${i}">${esc(r.name)}</option>`).join('')}</select></label>`:''}
      <label>Cycle boundary<input type="number" data-cycle-index value="0" min="0" max="${results[0].trace.length-1}" step="1"></label>
      <div class="cycle-step"><button type="button" data-cycle-step="-1" aria-label="Previous cycle" disabled>Previous</button><button type="button" data-cycle-step="1" aria-label="Next cycle">Next</button></div></div>
      <div data-cycle-readout aria-live="polite"></div><p class="chart-note">State counts use the expected number of people at the boundary. Costs and outcomes are ${denominator}, discounted to ${scoped?'branch entry':'the start of the analysis'}.</p></section>`;
  }
  function bindCycleExplorer(element, project, results, entryTime) {
    const input = element.querySelector('[data-cycle-index]');
    const strategy = element.querySelector('[data-cycle-strategy]');
    const buttons = Array.from(element.querySelectorAll('[data-cycle-step]'));
    const output = element.querySelector('[data-cycle-readout]');
    const render = () => {
      const r = results[Number(strategy?.value || 0)];
      const index = input.valueAsNumber;
      if (!Number.isInteger(index) || index < 0 || index >= r.trace.length) {
        output.textContent = 'Enter a whole cycle from 0 to ' + (r.trace.length-1) + '.';
        buttons.forEach(b=>b.disabled=true);
        return;
      }
      const boundary = r.trace[index], accrual = index ? r.rewards[index-1] : {cost:r.initialCost,effect:0,cumulativeCost:r.initialCost,cumulativeEffect:0};
      const cohort = Number(project.settings.cohort);
      const rows = project.states.map(s => {
        const share = boundary.states[s.id];
        return `<tr><th scope="row">${esc(s.name)}</th><td>${num(share*100,3)}%</td><td>${num(share*cohort,3)}</td></tr>`;
      });
      const time = entryTime === undefined ? 'Year ' + num(boundary.time,4) : 'Year ' + num(entryTime+boundary.time,4) + ' of the analysis · ' + num(boundary.time,4) + ' years since entry';
      output.innerHTML = `<h4>${esc(time)} · ${index?'end of cycle '+index:'initial distribution'}</h4><div class="cycle-readout-grid"><table class="data-table"><thead><tr><th scope="col">State</th><th scope="col">Share</th><th scope="col">Expected people</th></tr></thead><tbody>${rows.join('')}</tbody></table>
        <table class="data-table"><thead><tr><th scope="col">Reward</th><th scope="col">${index?'This cycle':'At entry'}</th><th scope="col">Cumulative</th></tr></thead><tbody>
        <tr><th scope="row">Cost (${esc(currency(project))})</th><td>${num(accrual.cost,4)}</td><td>${num(accrual.cumulativeCost,4)}</td></tr>
        <tr><th scope="row">${esc(outcome(project))}</th><td>${num(accrual.effect,6)}</td><td>${num(accrual.cumulativeEffect,6)}</td></tr></tbody></table></div>`;
      buttons.forEach(b=>b.disabled = index + Number(b.dataset.cycleStep) < 0 || index + Number(b.dataset.cycleStep) >= r.trace.length);
    };
    input.addEventListener('input',render);
    strategy?.addEventListener('change',render);
    buttons.forEach(b=>b.addEventListener('click',()=>{input.value = input.valueAsNumber + Number(b.dataset.cycleStep);render();}));
    render();
  }
  function tableRows(project,result) {
    if(!result||!result.results)return {};
    project={...project,settings:{...project.settings,...result.settings}};
    const reference=result.cea?.find(row=>row.id===result.comparatorId);
    const units={currency:currency(project),outcomeUnit:outcomeUnit(project),denominator:'Per initial person'};
    const output=result.results.length>1?{'CEA':(result.cea||[]).map(r=>flattenRow({...r,...units,comparator:reference?.name,comparatorId:reference?.id,wtp:result.settings?.wtp,incrementalNMB:reference&&r.id!==reference.id?r.nmb-reference.nmb:null,frontierStatus:frontierStatus(r,result)}))}:{'Expected outcomes':result.results.map(r=>({id:r.id,name:r.name,cost:r.cost,effect:r.effect,outcome:outcome(project),...units}))};
    if(result.results.length>1&&result.frontier?.points?.length)output['Efficient frontier']=result.frontier.points.map((r,i,points)=>flattenRow({...r,...units,comparedWith:i?points[i-1].name:null,incrementalCost:i?r.cost-points[i-1].cost:null,incrementalEffect:i?r.effect-points[i-1].effect:null}));
    result.results.forEach(r=>{
      const label=r.name+(result.results.filter(other=>other.name===r.name).length>1?' ['+r.id+']':'');
      if(r.trace && r.trace.length)output['Cohort - '+label]=r.trace.map(row=>({cycle:row.cycle,time:row.time,alive:row.alive,...Object.fromEntries(Object.entries(row.states).flatMap(([id,value])=>[['state.'+id,value],['expectedCount.'+id,value*Number(project.settings.cohort)]])),currency:currency(project),...cycleEconomics(r,row.cycle,Number(project.settings.cohort))}));
      if(r.rewards && r.rewards.length){
        output['Cycle rewards - '+label]=r.rewards.map(row=>flattenRow(row));
        output['Cost and outcome ledger - '+label]=periodRows(r).map(row=>({cycle:row.cycle,year:row.time,currency:currency(project),outcomeUnit:outcomeUnit(project),costPerPerson:row.cost,outcomePerPerson:row.effect,cumulativeCostPerPerson:row.cumulativeCost,cumulativeOutcomePerPerson:row.cumulativeEffect}));
      }
      if(r.nodeDetails && r.nodeDetails.length)output['Tree - '+label]=r.nodeDetails.map(row=>flattenRow(row));
      if(r.paths && r.paths.length){
        output['Terminal paths - '+label]=r.paths.map(row=>flattenRow(row));
        output['Pathway contributions - '+label]=r.paths.map((row,i)=>({pathway:row.pathway||row.label||'Path '+(i+1),path:row.path,nodeId:row.nodeId,probability:row.probability,expectedPeople:Number(project.settings.cohort)*row.probability,pathCost:row.cost,expectedCost:row.expectedCost??row.probability*row.cost,pathOutcome:row.effect,expectedOutcome:row.expectedEffect??row.probability*row.effect}));
        output['Pathway contributions - '+label].push({pathway:'TOTAL',path:'',nodeId:'',probability:r.paths.reduce((total,row)=>total+row.probability,0),expectedPeople:Number(project.settings.cohort),pathCost:null,expectedCost:r.cost,pathOutcome:null,expectedOutcome:r.effect});
      }
      if(r.policy && r.policy.length)output['Decision policy - '+label]=r.policy.map(row=>flattenRow(row));
      (r.embeddedMarkov||[]).forEach(entry=>{
        const tag=label+' / '+entry.nodeName+' ['+entry.nodeId+']',model=entry.model,branch=entry.result;
        const base={strategyId:r.id,strategy:r.name,nodeId:entry.nodeId,node:entry.nodeName,path:entry.path,reachProbability:entry.probability,expectedEntrants:Number(project.settings.cohort)*entry.probability,entryYear:entry.startTime};
        output['Markov summary - '+tag]=[{...base,conditionalCostAtEntry:branch.cost,conditionalEffectAtEntry:branch.effect,discountedCostAtAnalysisStart:entry.discountedCost,discountedEffectAtAnalysisStart:entry.discountedEffect,expectedCostPerInitialPerson:entry.weightedCost,expectedEffectPerInitialPerson:entry.weightedEffect}];
        output['Markov cohort - '+tag]=(branch.trace||[]).map(row=>({...base,cycle:row.cycle,yearsSinceEntry:row.time,analysisYear:entry.startTime+row.time,conditionalAlive:row.alive,...Object.fromEntries(Object.entries(row.states).flatMap(([id,value])=>[['conditionalState.'+id,value],['expectedCount.'+id,value*base.expectedEntrants]])),currency:currency(model),...cycleEconomics(branch,row.cycle,base.expectedEntrants)}));
        const dc=Math.pow(1+Number(project.settings.discountCost),-entry.startTime),de=Math.pow(1+Number(project.settings.discountEffect),-entry.startTime);
        output['Markov rewards - '+tag]=(branch.rewards||[]).map(row=>({...base,...flattenRow(row),yearsSinceEntry:row.time,analysisYear:entry.startTime+row.time,expectedCostPerInitialPerson:row.cost*dc*entry.probability,expectedEffectPerInitialPerson:row.effect*de*entry.probability,expectedCumulativeMarkovCost:row.cumulativeCost*dc*entry.probability,expectedCumulativeMarkovEffect:row.cumulativeEffect*de*entry.probability}));
      });
    });return output;
  }
  function markovResultsHTML(project,results,entryTime) {
    const unit=outcome(project),cur=currency(project);let html=cycleExplorer(project, results, entryTime);
      html+='<h2 class="result-section-title">Cohort outcomes over time</h2><div class="chart-grid">';
      html+=lineChart('Survival',results.map((r,i)=>({name:r.name,color:COLORS[i%COLORS.length],dash:DASHES[i%DASHES.length],points:r.trace.map(row=>({x:row.time,y:row.alive}))})),{xLabel:'Elapsed years (cycle boundary)',yLabel:'Proportion alive',yDomain:[0,1],yFormat:v=>Math.round(v*100)+'%',note:'Survival is the sum of all non-death states at each model boundary.'});
      html+=lineChart('Deaths per cycle',results.map((r,i)=>({name:r.name,color:COLORS[i%COLORS.length],dash:DASHES[i%DASHES.length],points:r.trace.slice(1).map((row,j)=>({x:row.time,y:Math.max(0,(r.trace[j].alive-row.alive)*project.settings.cohort)}))})),{xLabel:'Years at cycle end',yLabel:'New deaths in the cohort',zeroY:true,note:'New entries into absorbing death states in each cycle; not cumulative deaths.'});
      html+='</div><h2 class="result-section-title">Costs and effectiveness</h2><div class="chart-grid">';
      [['cost','Cost per cycle',`Cost per person (${cur})`],['effect',`${unit} per cycle`,`${unit} per person`],['cumulativeCost','Cumulative cost',`Cumulative cost (${cur})`],['cumulativeEffect',`Cumulative ${unit.toLowerCase()}`,`Cumulative ${unit.toLowerCase()}`]].forEach(([key,title,label])=>{
        const cumulative=key.startsWith('cumulative');
        html+=lineChart(title,results.map((r,i)=>({name:r.name,color:COLORS[i%COLORS.length],dash:DASHES[i%DASHES.length],points:(cumulative?periodRows(r):r.rewards).map(row=>({x:row.time,y:row[key]}))})),{xLabel:entryTime===undefined?'Years from model start':'Years since branch entry',yLabel:label,zeroY:true,note:cumulative?'The first point includes any one-off initial cost. The final point equals the total for this process.':'Each point is the discounted reward earned during that cycle. Cycle-end discounting applies.'});
      });html+='</div><h2 class="result-section-title">State membership</h2><div class="chart-grid">';
      results.forEach(r=>{
        html+=lineChart(r.name+' — state probabilities',project.states.map((s,i)=>({name:s.name,color:COLORS[i%COLORS.length],dash:DASHES[i%DASHES.length],points:r.trace.map(row=>({x:row.time,y:row.states[s.id]}))})),{xLabel:'Elapsed years (cycle boundary)',yLabel:'Proportion of original cohort',yDomain:[0,1],yFormat:v=>Math.round(v*100)+'%',note:'The state probabilities sum to one at every boundary, including absorbing states.'});
        html+=stackedCohort(project,r);
      });html+='</div><h2 class="result-section-title">Detailed cohort tables</h2>';
      results.forEach(r=>{
        const rows=r.trace.map(row=>({cycle:row.cycle,time:row.time,alive:row.alive,...Object.fromEntries(Object.entries(row.states).map(([id,value])=>['state.'+id,value]))}));
        html+=table(r.name+' — cohort trace',rows,[{key:'cycle',label:'Cycle'},{key:'time',label:'Year',format:v=>num(v,3)},...project.states.map(s=>({key:'state.'+s.id,label:s.name,format:v=>num(v,6)})),{key:'alive',label:'Alive',format:v=>num(v,6)}],{note:'All state entries are proportions of the original cohort.'});
        html+=table(r.name+' - cycle rewards',periodRows(r),[{key:'cycle',label:'Cycle'},{key:'time',label:'Year',format:v=>num(v,3)},{key:'cost',label:`Cost (${cur})`,format:v=>num(v,3)},{key:'effect',label:unit,format:v=>num(v,6)},{key:'cumulativeCost',label:'Cumulative cost',format:v=>num(v,3)},{key:'cumulativeEffect',label:`Cumulative ${unit.toLowerCase()}`,format:v=>num(v,6)}],{note:'Cycle 0 records the initial cost. Subsequent rows record cycle accruals. The final cumulative column includes both.'});
      });
    return html;
  }
  function studentPathways(project,results) {
    const cohort=Number(project.settings.cohort), costUnit=currency(project), effectUnit=outcome(project);
    const strategies=new Map(project.strategies.map(strategy=>[strategy.id,strategy]));
    const panels=results.map(result=>{
      const records=new Map(result.nodeDetails.map(row=>[row.id,row]));
      const factors=new Map();
      function visit(node,chanceSteps) {
        const record=records.get(node.id);
        if(!record || record.reachProbability<=0)return;
        if(!node.children?.length){factors.set(node.id,chanceSteps);return;}
        node.children.forEach((child,i)=>visit(child,record.type==='chance' ? chanceSteps.concat(record.probabilities[i]) : chanceSteps));
      }
      visit(strategies.get(result.id).tree,[]);
      const rows=result.paths.map(path=>{
        const steps=factors.get(path.nodeId)||[];
        const route=path.pathway ? path.pathway+' · '+path.path : path.path;
        return `<tr data-path-node="${esc(path.nodeId)}"><th scope="row">${esc(route)}</th><td>${steps.length?steps.map(p=>num(p,8)).join(' × '):'—'}</td><td>${num(100*path.probability,8)}%</td><td>${num(cohort*path.probability,8)}</td></tr>`;
      }).join('');
      const choices=(result.policy||[]).filter(choice=>records.get(choice.nodeId)?.reachProbability>0);
      const policy=choices.length ? '<p class="chart-note">Choices at the current willingness to pay: '+choices.map(choice=>esc(choice.nodeName)+' → <strong>'+esc(choice.selectedChildName)+'</strong>').join('; ')+'. Only paths reached under these choices are shown.</p>' : '';
      const payoffs=table('Costs and outcomes by pathway',result.paths,[
        {key:'path',label:'Pathway'},
        {key:'cost',label:'Cost on this path ('+costUnit+')',format:v=>num(v,6)},
        {key:'effect',label:effectUnit+' on this path',format:v=>num(v,6)},
        {key:'expectedCost',label:'Weighted cost ('+costUnit+')',format:v=>num(v,6)},
        {key:'expectedEffect',label:'Weighted '+effectUnit,format:v=>num(v,6)}
      ],{limit:Infinity,note:'Each weighted value is the path payoff multiplied by the probability of taking that path. Adding the weighted values gives the strategy total per starting person.'});
      return `<section class="pathway-strategy"><h3>${esc(result.name)}</h3>${policy}<div class="table-scroll"><table class="data-table pathway-table" data-strategy-paths="${esc(result.id)}"><caption class="sr-only">${esc(result.name)} — patients by pathway</caption><thead><tr><th scope="col">Pathway</th><th scope="col">Chance steps</th><th scope="col">Path probability</th><th scope="col">Expected people</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><th scope="row">All reached paths</th><td></td><td>${num(result.paths.reduce((sum,path)=>sum+path.probability,0)*100,8)}%</td><td>${num(cohort,8)}</td></tr></tfoot></table></div>${payoffs}<p class="chart-note">Expected cost per person: ${esc(money(project,result.cost))}. Expected ${esc(effectUnit)} per person: ${num(result.effect,6)}.</p></section>`;
    });
    return '<div data-pathway-results><h2 class="result-section-title">Patients by pathway</h2><p class="chart-note">Each strategy starts with '+num(cohort,8)+' people. Multiply the probabilities at its chance events to get the probability of each complete path.</p>'+panels.join('')+'</div>';
  }
  function studentTree(project, options = {}) {
    const result = options.result;
    const unit = outcome(project), cur = currency(project);
    const kinds = {chance:'Chance event', decision:'Decision', terminal:'Outcome', markov:'Markov cohort'};
    const icon = type => '<svg viewBox="0 0 26 26" aria-hidden="true">'+treeSymbol(type,13,13)+'</svg>';
    const winnerIds = new Set(result?.preferred || []);
    function payoffs(cost, effect) {
      return '<span class="roll-payoff">'+esc(cur)+' '+esc(num(cost,4))+' · '+esc(num(effect,6))+' '+esc(effect===1 && project.settings.outcome!=='custom'?outcomeUnit(project):unit)+'</span>';
    }
    const choice = (n, label) => '<span class="roll-choice" data-choice="'+esc(n)+'">'+esc(label)+'</span>';
    function armTree(arm, index) {
      const armResult = result?.results[index];
      const records = new Map((armResult?.nodeDetails || []).map(rec=>[rec.id,rec]));
      const seen = new Set();
      function branch(node, enteringCost, enteringEffect, prob, badge, isRoot=false) {
        if (!node || seen.has(node)) return '';
        seen.add(node);
        const rec = records.get(node.id), children = node.children || [];
        const active = arm.id===options.strategyId && node.id===options.nodeId;
        const common = 'class="roll-card'+(result?'':' pw-node')+'"';
        const start = result ? '<div '+common+' data-roll-node="'+esc(node.id)+'">' :
          '<button type="button" '+common+' data-pw-arm="'+esc(arm.id)+'" data-pw-node="'+esc(node.id)+'" aria-pressed="'+active+'">';
        const name = !result && options.displayName ? options.displayName(node) : node.name;
        const info = rec ? payoffs(enteringCost+rec.subtreeCost,enteringEffect+rec.subtreeEffect) : '';
        const chanceLabel = prob===undefined ? '' : '<span class="pw-prob">'+(finite(prob)?esc(num(prob*100,6))+'%':'—')+'</span>';
        const sub = isRoot ? '<strong class="roll-arm">'+esc(arm.name)+'</strong>' : '';
        const type = kinds[node.type] || 'Node';
        const card = start+sub+'<span class="roll-caption">'+icon(node.type)+'<span class="pw-node-name">'+esc(name||type)+'</span></span>'+
          '<span class="roll-meta">'+esc(type)+chanceLabel+'</span>'+info+badge+(result?'</div>':'</button>');
        let childrenHTML='';
        if (children.length) {
          const probValues = !result && node.type==='chance' ? options.probabilities(node).values : null;
          const chosen = rec?.selectedChild;
          const best = records.get(chosen);
          const score = row => result.settings.wtp*row.subtreeEffect-row.subtreeCost;
          const tied = best ? children.filter(c=>Math.abs(score(records.get(c.id))-score(best))<=1e-9) : [];
          const selected = new Set(tied.map(c=>c.id));
          childrenHTML='<ul>'+children.map((child,i)=>{
            let mark='';
            if (best && selected.has(child.id)) {
              mark=tied.length>1 ? choice('tie',child.id===chosen?'Tied · used in total':'Tied') : choice('preferred','Preferred here');
            }
            const p=node.type==='chance' ? (rec?rec.probabilities[i]:probValues.get(child.id)??null) : undefined;
            return branch(child,enteringCost+(rec?.nodeCost||0),enteringEffect+(rec?.nodeEffect||0),p,mark);
          }).join('')+'</ul>';
        }
        return '<li'+(badge?' class="roll-highlight"':'')+'>'+card+childrenHTML+'</li>';
      }
      const preferred = result && project.strategies.length>1 && winnerIds.has(arm.id);
      const badge = preferred ? (winnerIds.size>1 ? choice('tie','Tied for preferred') : choice('preferred','Preferred')) : '';
      return branch(arm.tree,armResult?.initialCost||0,0,undefined,badge,true);
    }
    const winner=result?.results.find(r=>winnerIds.has(r.id));
    const rootPayoff=winner && winnerIds.size===1 ? payoffs(winner.cost,winner.effect) : '';
    const winningName = winner && project.strategies.length>1 ? '<strong class="roll-arm roll-winner">'+
      (winnerIds.size===1 ? esc(winner.name) : winnerIds.size+' strategies tied')+'</strong>' : '';
    const root='<div class="roll-card roll-root"><span class="roll-caption">'+icon('decision')+'Choose strategy</span>'+winningName+rootPayoff+'</div>';
    const diagram='<div class="roll-scroll" tabindex="0" role="region" aria-label="'+(result?'Rolled-back decision tree':'Decision tree for all strategies')+'"><ul class="roll-tree"><li>'+root+'<ul>'+project.strategies.map(armTree).join('')+'</ul></li></ul></div>';
    if (!result) return '<h3>Decision tree</h3>'+diagram;
    const threshold=num(result.settings.wtp,4)+' '+cur+' per '+outcomeUnit(project);
    return '<section data-tree-rollback><h3>Tree rollback</h3><p class="chart-note">Read from the outcomes back to the decision. Each payoff includes earlier costs and outcomes on that path. Chance nodes average their branches by probability. At '+esc(threshold)+', the preferred choice maximises net monetary benefit (outcome × threshold − cost).</p>'+diagram+'</section>';
  }


  function renderResults(project,result,container,options={}) {
    if(!container)return;
    if(!result){container.innerHTML='<div class="empty-state"><h3>Run your model</h3><p>Results will include cost-effectiveness comparisons, charts and detailed tables.</p></div>';return;}
    if(!result.valid){container.innerHTML=messages(result);return;}
    project={...project,settings:{...project.settings,...result.settings}};
    const results=result.results||[], unit=outcome(project),cur=currency(project);
    let html=messages(result);
    const panels=[],inspectors=[];
    const directCohorts=project.type==='markov' || project.strategies.every(strategy=>strategy.tree?.type==='markov');
    const patients=patientSeries(project,results);
    const detailedViews=!options.student;
    if(patients.length)panels.push({label:'Patients, costs and utilities',html:patientPanel(patients)});
    const comparator=results.find(r=>r.id===result.comparatorId)||results[0],currentWTP=result.settings?.wtp??project.settings.wtp;
    const settings = result.settings || project.settings;
    const timeframe = project.type==='markov' ? num(settings.cycles*settings.cycleLength,4)+'-year horizon' : 'Rewards at their specified payoff years';
    html+=`<p class="result-assumptions">${esc(timeframe)} · annual discount rates: ${num(settings.discountCost*100,3)}% for costs and ${num(settings.discountEffect*100,3)}% for outcomes. Values are per initial person.</p>`;
    if(result.followUp?.length){
      if(result.unequalFollowUp)html+='<p class="notice" role="status">Cohort branches end at different times. Review follow-up before interpreting the economic comparison.</p>';
      html+=table('Cohort follow-up',result.followUp,[
        {key:'strategy',label:'Strategy'},{key:'path',label:'Cohort pathway'},
        {key:'entry',label:'Entry year',format:v=>num(v,6)},{key:'end',label:'End year',format:v=>num(v,6)}
      ],{open:result.unequalFollowUp});
    }
    if(results.length===1){html+=table('Expected outcomes',results,[{key:'name',label:'Model'},{key:'cost',label:`Cost (${cur})`,format:v=>num(v,2)},{key:'effect',label:unit,format:v=>num(v,6)}],{open:true,note:'Costs and outcomes are per initial person.'});}
    else {
    const winners=result.cea.filter(r=>result.preferred.includes(r.id)).map(r=>r.name);
    const reference=result.cea.find(r=>r.id===comparator.id);
    const threshold=money(project,currentWTP)+' per '+outcomeUnit(project);
    const headline=winners.length>1?winners.join(' and ')+' tie for highest net monetary benefit.':winners[0]+' has the highest net monetary benefit.';
    const reading=Number(currentWTP)===0?'At a threshold of zero, each outcome unit is valued at zero. The ranking therefore depends entirely on cost.':'The model values each additional '+outcomeUnit(project)+' at '+money(project,currentWTP)+'. Net monetary benefit is this value times the expected outcome, less the expected cost.';
    html+=`<section class="cea-reading"><h3>${esc(headline)}</h3><p>${esc(reading)}</p><dl><div><dt>Comparator</dt><dd>${esc(comparator.name)}</dd></div><div><dt>Willingness to pay</dt><dd>${esc(threshold)}</dd></div></dl></section>`;
    if(result.cea.length===2){
      const other=result.cea.find(r=>r.id!==reference.id);
      const costText=Math.abs(other.deltaCost)<1e-8?'has the same cost':'costs '+money(project,Math.abs(other.deltaCost))+(other.deltaCost<0?' less':' more');
      const inputUnit=outcomeUnit(project);
      const plural=inputUnit==='QALY'?'QALYs':inputUnit==='life-year'?'life-years':/\bunit$/i.test(inputUnit)?inputUnit+'s':null;
      const effectText=Math.abs(other.deltaEffect)<1e-10?'has the same expected outcome':plural?'yields '+num(Math.abs(other.deltaEffect),6)+(other.deltaEffect<0?' fewer ':' more ')+plural:'changes '+unit.toLowerCase()+' by '+num(other.deltaEffect,6)+' ('+inputUnit+')';
      const trade=finite(other.icer)?' This represents '+money(project,other.icer)+(other.deltaEffect<0?' saved per '+outcomeUnit(project)+' forgone.':' per additional '+outcomeUnit(project)+'.'):'';
      html+=`<p class="pair-reading">Compared with <strong>${esc(comparator.name)}</strong>, ${esc(other.name)} ${esc(costText)} and ${esc(effectText)} per initial person.${esc(trade)}</p>`;
    }
    html+=table('Cost-effectiveness results',result.cea||[],[
      {key:'name',label:'Strategy'},{key:'cost',label:`Cost (${cur})`,format:v=>num(v,2)},
      {key:'effect',label:unit,format:v=>num(v,6)},
      {key:'nmb',label:`NMB (${cur})`,format:v=>num(v,2)},
      {key:'id',label:'Across all strategies',format:(_,row)=>frontierStatus(row,result)}
    ],{open:true});
    html+=table('Incremental results versus '+comparator.name,result.cea.filter(r=>r.id!==reference.id),[
      {key:'name',label:'Strategy'},{key:'deltaCost',label:`Incremental cost (${cur})`,format:v=>num(v,2)},
      {key:'deltaEffect',label:`Incremental ${unit.toLowerCase()}`,format:v=>num(v,4)},
      {key:'icer',label:`ICER (${cur}/${outcomeUnit(project)})`,format:v=>num(v,2)},
      {key:'nmb',label:`Incremental NMB (${cur})`,format:v=>num(v-reference.nmb,2)},{key:'status',label:'Versus comparator'}
    ],{open:true,note:'Differences are strategy minus '+comparator.name+'. Positive incremental NMB favours the strategy. A positive ICER for a less effective, cheaper strategy measures savings per unit of outcome forgone. For dominance or equal outcomes, use the cost and outcome differences.'});
    if(result.frontier?.points?.length)html+=table('Efficient frontier',result.frontier.points,[{key:'name',label:'Strategy'},{key:'cost',label:`Cost (${cur})`,format:v=>num(v,2)},{key:'effect',label:unit,format:v=>num(v,4)},{key:'incrementalICER',label:`Sequential ICER (${cur}/${outcomeUnit(project)})`,format:v=>num(v,2)}],{open:results.length>2,note:'Strategies ordered by effectiveness after removing strong and extended dominance. Each sequential ICER compares with the previous strategy on this frontier; it can differ from the comparator-based ICER above.'});
    html+='<div class="chart-grid">'+ceaPlot(project,result)+nmbPlot(project,result)+'</div>';}
    const economics={economic:true,label:results.length>1?'Economic comparison':'Expected outcomes',html};
    if (options.economicFirst || (detailedViews && !directCohorts)) panels.unshift(economics);
    else panels.push(economics);
    if (options.student && project.type==='tree') panels.unshift({label:'Pathways',html:studentTree(project,{result})+(directCohorts?'':studentPathways(project,results))});
    html='';
    if(detailedViews && project.type==='markov') {
      html+=markovResultsHTML(project,results);
      inspectors.push({project,results});
      panels.push({label:'Cohort and cycles',html});
    } else if(detailedViews) {
      results.forEach(r=>{
        if(r.paths?.length){
          const rows=r.paths.map((path,i)=>({...path,pathway:path.pathway||path.label||'Path '+(i+1),expectedCost:path.expectedCost??path.probability*path.cost,expectedEffect:path.expectedEffect??path.probability*path.effect}));
          rows.push({pathway:'TOTAL',probability:rows.reduce((total,path)=>total+path.probability,0),cost:null,expectedCost:r.cost,effect:null,expectedEffect:r.effect});
          html+=table(r.name+' — pathway contributions',rows,[{key:'pathway',label:'Pathway'},{key:'probability',label:'Path probability',format:v=>num(v,8)},{key:'cost',label:`Path cost (${cur})`,format:v=>num(v,4)},{key:'expectedCost',label:'Expected cost contribution',format:v=>num(v,6)},{key:'effect',label:project.settings.outcome==='custom'&&/utility/i.test(unit)?'Utility':`Path ${unit.toLowerCase()}`,format:v=>num(v,6)},{key:'expectedEffect',label:project.settings.outcome==='custom'&&/utility/i.test(unit)?'Expected utility contribution':'Expected outcome contribution',format:v=>num(v,6)}],{open:true,note:'Multiply the conditional branch probabilities along each path to obtain its joint probability. Each expected contribution equals path probability × the complete discounted path payoff. Sum the contributions to obtain the strategy totals; intermediate values are not rounded during calculation.'});
        }
        if(r.nodeDetails?.length)html+=table(r.name+' - node calculations',r.nodeDetails,[{key:'name',label:'Node'},{key:'type',label:'Type'},{key:'reachProbability',label:'Reach probability',format:v=>num(v,6)},{key:'nodeCost',label:'Node cost',format:v=>num(v,3)},{key:'nodeEffect',label:'Node effect',format:v=>num(v,6)},{key:'subtreeCost',label:'Subtree cost',format:v=>num(v,3)},{key:'subtreeEffect',label:'Subtree effect',format:v=>num(v,6)},{key:'selectedChild',label:'Chosen child'}],{note:'Each subtree includes its descendants. Use the pathway contribution table to add mutually exclusive contributions.'});
        if(r.paths?.length)html+=table(r.name+' — terminal pathways',r.paths,[{key:'path',label:'Pathway'},{key:'probability',label:'Probability',format:v=>num(v,6)},{key:'cost',label:`Path cost (${cur})`,format:v=>num(v,3)},{key:'effect',label:`Path ${unit.toLowerCase()}`,format:v=>num(v,6)}],{note:'Path costs and effects include ancestor rewards. Decision branches reflect the optimal policy at the selected WTP.'});
      });
      html+='<div class="chart-grid">'+barChart(project,result,'cost','Expected cost',`Cost per person (${cur})`)+barChart(project,result,'effect','Expected effectiveness',`${unit} per person`)+'</div>';
      panels.push({label:'Pathway accounting',html});
    }
    const embedded=detailedViews ? results.flatMap(r=>(r.embeddedMarkov||[]).map(entry=>({strategy:r,...entry}))) : [];
    if(embedded.length){
      html='<h2 class="result-section-title">Markov branches: outcomes by cycle</h2><p class="chart-note">Expected entrants equal the original cohort size multiplied by branch reach. Costs and outcomes in each branch trace are conditional on entry.</p>';
      embedded.forEach(entry=>{
        const branchProject={...entry.model,settings:{...entry.model.settings,cohort:Number(project.settings.cohort)*entry.probability}};
        const branchResult={...entry.result,name:entry.strategy.name+' / '+entry.nodeName};
        html+=`<details class="results-table embedded-markov-results" ${embedded.length<=2?'open':''}><summary>${esc(branchResult.name)} — Markov process</summary><p class="chart-note">Entry year: ${num(entry.startTime,4)}. Reach probability: ${num(entry.probability*100,4)}%. Expected entrants: ${num(branchProject.settings.cohort,3)}. ${entry.probability===0?'This branch is not reached under the current decision policy; its conditional outcomes are shown for inspection.':''}</p>`;
        html+=table('Contribution of this Markov process',[{conditionalCost:entry.result.cost,conditionalEffect:entry.result.effect,weightedCost:entry.weightedCost,weightedEffect:entry.weightedEffect}],[{key:'conditionalCost',label:`Cost per entrant at entry (${cur})`,format:v=>num(v,4)},{key:'conditionalEffect',label:`${unit} per entrant at entry`,format:v=>num(v,6)},{key:'weightedCost',label:'Cost contribution per initial person',format:v=>num(v,4)},{key:'weightedEffect',label:'Outcome contribution per initial person',format:v=>num(v,6)}],{open:true,note:'Contribution columns apply reach probability and discount from branch entry to the overall analysis start. They include this Markov process only; tree-path and node-entry rewards are accounted for separately in the strategy totals.'});
        html+='<p class="chart-note">The following cycle costs and outcomes are per person entering this process, discounted to branch entry. Years on the charts are years since entry. State probabilities sum to one within this conditional cohort.</p>'+markovResultsHTML(branchProject,[branchResult],entry.startTime)+'</details>';
        inspectors.push({project:branchProject,results:[branchResult],entryTime:entry.startTime});
      });
      panels.push({label:'Markov branches',html});
    }
    resultPanelTabs(panels,container);
    bindPatientPanel(container,patients);
    container.querySelectorAll('.cycle-explorer').forEach((el,i)=>{const view=inspectors[i];bindCycleExplorer(el,view.project,view.results,view.entryTime);});
    connectDownloads(container);
  }
  function comparisonPair(project,result) {
    return {target:project.strategies.find(s=>s.id===result.targetId)?.name||'Target',comparator:project.strategies.find(s=>s.id===result.comparatorId)?.name||'Comparator'};
  }
  function comparisonNote(project,result) {
    const pair=comparisonPair(project,result);
    return `<p class="chart-note">Target: ${esc(pair.target)}. Comparator: ${esc(pair.comparator)}. Incremental results are target minus comparator. Positive incremental NMB favours the target. WTP: ${esc(money(project,result.wtp??project.settings.wtp))} per ${esc(outcomeUnit(project))}.</p>`;
  }
  function tornado(project,result) {
    const rows=(result.rows||[]).slice().sort((a,b)=>b.span-a.span),id='ml-chart-'+(++serial),width=780,height=Math.max(240,rows.length*47+135),left=270,right=width-25,top=25,bottom=height-110;
    const values=rows.flatMap(r=>[r.minINMB,r.maxINMB]).concat(result.baseINMB),xd=domain(values,false,.15),X=v=>left+(v-xd[0])/(xd[1]-xd[0])*(right-left);
    const pair=comparisonPair(project,result);
    let html=svgStart(id,'One-way sensitivity tornado',width,height,`Range of incremental net monetary benefit across sampled input values. Target: ${pair.target}; comparator: ${pair.comparator}; WTP: ${result.wtp??project.settings.wtp} ${currency(project)} per ${outcome(project)}.`);
    ticks(...xd).forEach(v=>{html+=`<line x1="${X(v)}" x2="${X(v)}" y1="${top}" y2="${bottom}" stroke="${GRID}"/>`+text(X(v),bottom+23,short(v),'text-anchor="middle"');});
    rows.forEach((r,i)=>{const y=top+22+i*47,l=X(r.minINMB),h=X(r.maxINMB);
      html+=text(left-15,y-2,r.parameter,'text-anchor="end" font-weight="600"')+text(left-15,y+14,`${num(r.low,4)} to ${num(r.high,4)}; base ${num(r.base,4)}`,'text-anchor="end" font-size="9" fill="'+MUTED+'"');
      html+=`<rect x="${l}" y="${y-7}" width="${Math.max(1,h-l)}" height="14" fill="${COLORS[0]}"/>`;
    });
    html+=`<line x1="${X(result.baseINMB)}" x2="${X(result.baseINMB)}" y1="${top}" y2="${bottom}" stroke="${INK}" stroke-dasharray="3 3"/>`+text((left+right)/2,bottom+47,`Incremental NMB (${currency(project)} per person)`,'text-anchor="middle" font-weight="600"');
    html+=legend([{name:'Sampled INMB range',color:COLORS[0]},{name:'Base INMB '+num(result.baseINMB,1),color:INK,dash:'3 3'}],height-22,width)+'</svg>';
    return card('One-way sensitivity tornado',html,id,'Each bar spans the lowest to highest incremental NMB found on the sampled grid. Between-grid extremes can be missed. Ranges are those entered in the parameter table; they are not automatically confidence intervals.');
  }
  function scatter(project,psa,wtp) {
    const id='ml-chart-'+(++serial),draws=psa.draws||[],xd=domain(draws.map(r=>r.effect),true,.08),yd=domain(draws.map(r=>r.cost),true,.08);
    const pair=comparisonPair(project,psa);
    const f=plotFrame(id,'Probabilistic incremental cost-effectiveness',{xDomain:xd,yDomain:yd,xLabel:`Incremental ${outcome(project).toLowerCase()} per person`,yLabel:`Incremental cost (${currency(project)})`,bottom:88,description:`${draws.length} shared parameter draws. Target: ${pair.target}; comparator: ${pair.comparator}. All differences are target minus comparator. WTP line: ${wtp} ${currency(project)} per ${outcome(project)}. Teal: target has higher NMB; orange: comparator has higher NMB.`});
    let html=f.html;
    html+=`<g clip-path="url(#${id}-clip)"><line x1="${f.X(xd[0])}" y1="${f.Y(wtp*xd[0])}" x2="${f.X(xd[1])}" y2="${f.Y(wtp*xd[1])}" stroke="${INK}" stroke-dasharray="5 4"/>`;
    const stride=Math.max(1,Math.ceil(draws.length/2500));
    draws.forEach((r,i)=>{if(i%stride)return;html+=`<circle cx="${f.X(r.effect)}" cy="${f.Y(r.cost)}" r="2.4" fill="${wtp*r.effect-r.cost>=0?COLORS[0]:COLORS[1]}" fill-opacity=".4"/>`;});html+='</g>';
    if(xd[0]<=0&&xd[1]>=0)html+=`<line x1="${f.X(0)}" x2="${f.X(0)}" y1="${f.box.top}" y2="${f.box.bottom}" stroke="#8296a1"/>`;
    if(yd[0]<=0&&yd[1]>=0)html+=`<line x1="${f.box.left}" x2="${f.box.right}" y1="${f.Y(0)}" y2="${f.Y(0)}" stroke="#8296a1"/>`;
    html+=legend([{name:pair.target,color:COLORS[0]},{name:pair.comparator,color:COLORS[1]},{name:'WTP '+num(wtp,0),color:INK,dash:'5 4'}],f.height-22)+'</svg>';
    return card('Probabilistic incremental cost-effectiveness',html,id,`${draws.length} shared parameter draws. Each point is target minus comparator. ${stride>1?'The display is evenly thinned; calculations use every draw. ':''}Uncertainty comes from the distributions you specified.`);
  }
  function renderSensitivity(project,oneway,psa,container,options={}) {
    if(!container)return;
    let html='';
    if(oneway){html+=messages(oneway);if(oneway.valid && oneway.rows?.length){
      const top=oneway.rows.reduce((best,row)=>row.span>best.span?row:best,oneway.rows[0]);
      const spread=top.span>0?`The largest sampled INMB range is ${money(project,top.span)} for ${top.parameter}.`:'Each selected parameter has constant incremental NMB across its sampled values.';
      const switching=oneway.rows.filter(row=>{
        const samples=[oneway.baseINMB,row.lowINMB,row.highINMB,...(oneway.curves||[]).filter(pt=>pt.parameter===row.parameter).map(pt=>pt.inmb)];
        return samples.some(v=>v<0)&&samples.some(v=>v>0);
      });
      html+='<h2 class="result-section-title">One-way sensitivity</h2>'+comparisonNote(project,oneway)+'<p class="pair-reading">'+esc(spread)+' '+esc(switching.length?'The preferred member of this pair changes across tested values for '+switching.map(r=>r.parameter).join(', ')+'.':'The sampled values show no reversal in the sign of incremental NMB.')+'</p><div class="chart-grid">'+tornado(project,oneway)+'<section class="chart-card"><div class="chart-toolbar"><h3>Parameter curve</h3><label>Parameter <select data-sensitivity-curve>'+oneway.rows.map(r=>`<option value="${esc(r.parameter)}">${esc(r.parameter)}</option>`).join('')+'</select></label></div><div data-curve-output></div></section></div>';
      html+=table('One-way sensitivity endpoints',oneway.rows,[{key:'parameter',label:'Parameter'},{key:'low',label:'Low',format:v=>num(v,5)},{key:'base',label:'Base',format:v=>num(v,5)},{key:'high',label:'High',format:v=>num(v,5)},{key:'lowINMB',label:'INMB at low',format:v=>num(v,3)},{key:'highINMB',label:'INMB at high',format:v=>num(v,3)},{key:'span',label:'Sampled INMB span',format:v=>num(v,3)}]);
    }}
    if(psa){html+=messages(psa);if(psa.valid && psa.draws?.length){const wtp=Number(psa.wtp??project.settings.wtp)||0;
      const draws=psa.draws,count=draws.length,positive=draws.filter(d=>d.inmb>0).length,tied=draws.filter(d=>d.inmb===0).length;
      const mean=draws.reduce((value,d)=>value+d.inmb/count,0);
      const pair=comparisonPair(project,psa);
      html+='<h2 class="result-section-title">Probabilistic sensitivity analysis</h2>'+comparisonNote(project,psa)+
        `<section class="cea-reading"><h3>${num(count,0)} paired draws · seed ${esc(psa.seed)}</h3><p>Mean incremental NMB was ${esc(money(project,mean))} per person. ${esc(pair.target)} had higher NMB than ${esc(pair.comparator)} in ${num(100*positive/count,1)}% of draws. ${tied?num(100*tied/count,1)+'% were tied.':''}</p>`+
        ((project.type==='tree' && project.strategies.some(s=>containsDecision(s.tree)))?`<p>${psa.policyMode==='fixed-base'?'Internal choices were fixed at base-case parameter values and WTP '+esc(money(project,psa.policyWtp??wtp))+' per '+esc(outcomeUnit(project))+' for all draws and thresholds.':'Internal choices could change with each draw and threshold. These results evaluate draw-specific choices.'}</p>`:'')+
        '</section><div class="chart-grid">'+scatter(project,psa,wtp);
      html+=lineChart('Cost-effectiveness acceptability curve',project.strategies.map((s,i)=>({name:s.name,color:COLORS[i%COLORS.length],dash:DASHES[i%DASHES.length],points:(psa.ceac||[]).map(row=>({x:row.wtp,y:row.probabilities[s.id]}))})),{xLabel:`Willingness to pay (${currency(project)} per ${outcomeUnit(project)})`,yLabel:'Probability of highest net benefit',yDomain:[0,1],yFormat:v=>Math.round(v*100)+'%',note:'At each threshold, choose the highest NMB within every shared parameter draw. Ties are split equally; probabilities sum to one. These probabilities depend on your uncertainty assumptions.'});html+='</div>';
      html+=table('PSA incremental draws',psa.draws.map((r,i)=>({iteration:i+1,cost:r.cost,effect:r.effect,inmb:r.inmb})),[{key:'iteration',label:'Draw'},{key:'cost',label:'Incremental cost',format:v=>num(v,3)},{key:'effect',label:`Incremental ${outcome(project).toLowerCase()}`,format:v=>num(v,6)},{key:'inmb',label:'Incremental NMB',format:v=>num(v,3)}]);
      html+=table('Acceptability probabilities',(psa.ceac||[]).map(row=>({wtp:row.wtp,...row.probabilities})),[{key:'wtp',label:`WTP (${currency(project)})`,format:v=>num(v,2)},...project.strategies.map(s=>({key:s.id,label:s.name,format:v=>finite(v)?num(Number(v)*100,2)+'%':'—'}))],{note:'Fraction of shared parameter draws in which each strategy has the highest net monetary benefit; ties are split equally.'});
    }}
    container.innerHTML=html||'<div class="empty-state"><h3>Explore uncertainty</h3><p>Set low/high ranges or distributions in the parameter table, then run one-way analysis or PSA. The app does not invent uncertainty estimates.</p></div>';
    if(oneway?.valid && oneway.rows?.length){
      const select=container.querySelector('[data-sensitivity-curve]'),target=container.querySelector('[data-curve-output]');
      const selected=options.parameterName||options.parameter;if(selected&&Array.from(select.options).some(o=>o.value===selected))select.value=selected;
      const render=()=>{const rows=(oneway.curves||[]).filter(r=>r.parameter===select.value);target.innerHTML=lineChart(select.value+' — incremental NMB',[{name:'Incremental net benefit',color:COLORS[0],points:rows.map(r=>({x:r.value,y:r.inmb}))}],{xLabel:select.value,yLabel:`Incremental NMB (${currency(project)})`,zeroLine:true,note:'Positive incremental net benefit favours the target strategy at the selected willingness to pay.'});connectDownloads(target);};
      select.addEventListener('change',render);render();
    }
    connectDownloads(container);
  }
  function containsDecision(node) {
    return !!node && (node.type==='decision' || (node.children||[]).some(containsDecision));
  }
  function evaluate(text,environment) {
    if(global.ModelEngine?.evaluateExpression){try{return global.ModelEngine.evaluateExpression(String(text),environment);}catch(_){return null;}}
    return finite(text)?Number(text):null;
  }
  function diagramEnvironment(project) {const env=Object.create(null);(project.parameters||[]).forEach(p=>env[p.name]=Number(p.value));env.cycle=1;env.t=0;env.dt=Number(project.settings.cycleLength??1);return env;}
  function shortened(s,n=24) {s=String(s||'');return s.length>n?s.slice(0,n-1)+'…':s;}
  function nodeLabel(name, x, y) {
    const value=String(name).trim(), limit=23;
    const at=value.length<=limit?value.length:value.lastIndexOf(' ',limit);
    const split=at>8?at:Math.min(limit,value.length);
    const second=value.slice(split).trim();
    const label=(s,dy)=>text(x,y+dy,s,'font-weight="600" font-size="11"');
    return second?label(value.slice(0,split),-8)+label(shortened(second,limit),6):label(value,0);
  }
  function markovDiagram(project,strategy,options={}) {
    const interactive = !!(options.onSelectState || options.onSelectTransition);
    const states=project.states||[],n=states.length,id='ml-diagram-'+(++serial);if(!n)return '<div class="empty-state">Add states to draw the Markov model.</div>';
    if(n>25)return `<div class="empty-state"><h3>${n} health states</h3><p>The transition matrix gives the clearest view of a model of this size. It contains every state and transition expression; the circular diagram is available for up to 25 states.</p></div>`;
    const radius=n<=4?165:Math.max(190,n*25),width=Math.max(700,radius*2+300),height=Math.max(530,radius*2+240),cx=width/2,cy=height/2;
    const nodes=states.map((s,i)=>({...s,index:i,x:cx+Math.cos(-Math.PI/2+i*2*Math.PI/n)*radius,y:cy+Math.sin(-Math.PI/2+i*2*Math.PI/n)*radius}));
    const env=diagramEnvironment(project),edges=[];
    let timeDependent=false;
    nodes.forEach(from=>{
      const row=strategy.transitions?.[from.id]||{},values=Object.create(null),auto=[];
      let sum=0;
      const expression = to => row[to.id] ?? (from.id===to.id?'auto':'0');
      nodes.forEach(to=>{
        const expr=String(expression(to)).trim();
        if(expr.toLowerCase()==='auto'){auto.push(to.id);return;}
        if(/\b(?:cycle|t)\b/.test(expr))timeDependent=true;
        const v=interactive && expr==='' ? null : evaluate(expr,env);
        values[to.id]=v;
        if(finite(v))sum+=v;
      });
      if(auto.length===1 && Object.values(values).every(finite))values[auto[0]]=1-sum;
      nodes.forEach(to=>{
        const value=values[to.id];
        if(finite(value) ? Math.abs(value)<1e-12 : interactive)return;
        edges.push({from,to,value,expr:expression(to)});
      });
    });
    const edgeSet=new Set(edges.map(e=>e.from.id+'\u0000'+e.to.id)),dense=edges.length>n*3.5||n>10;
    const boundary=(ux,uy,pad=0)=>Math.min(Math.abs(ux)>1e-9?69/Math.abs(ux):Infinity,Math.abs(uy)>1e-9?29/Math.abs(uy):Infinity)+pad;
    const valueLabel = v => interactive ? num(100 * v, 4) + '%' : num(v, 3);
    const description = interactive
      ? 'First-cycle transition probabilities. Select a state or arrow to edit its table entry below.'
      : 'First-cycle transition diagram. The transition matrix is the complete editable specification.';
    let html=svgStart(id,'Markov states and transitions',width,height,description,interactive ? 'group' : 'img');
    html+=`<defs><marker id="${id}-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z" fill="#8ba0ac"/></marker></defs>`;
    edges.forEach(({from:a,to:b,value,expr})=>{
      let d,lx,ly;
      if(a.id===b.id){const ux=(a.x-cx)/radius,uy=(a.y-cy)/radius,tx=-uy,ty=ux,bound=boundary(ux,uy,2),x=a.x+ux*bound,y=a.y+uy*bound;
        d=`M${x-tx*18},${y-ty*18} C${x+ux*60-tx*45},${y+uy*60-ty*45} ${x+ux*60+tx*45},${y+uy*60+ty*45} ${x+tx*18},${y+ty*18}`;lx=x+ux*63;ly=y+uy*63+3;}
      else{const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1,ux=dx/len,uy=dy/len;
        const startDist=boundary(ux,uy,2),endDist=boundary(ux,uy,5),startX=a.x+ux*startDist,startY=a.y+uy*startDist,endX=b.x-ux*endDist,endY=b.y-uy*endDist;
        const reverse=edgeSet.has(b.id+'\u0000'+a.id),bend=reverse?27:0,mx=(startX+endX)/2-uy*bend,my=(startY+endY)/2+ux*bend;
        const t=.37+((a.index*7+b.index*3)%5)*.05,q=1-t;
        d=`M${startX},${startY} Q${mx},${my} ${endX},${endY}`;lx=q*q*startX+2*q*t*mx+t*t*endX;ly=q*q*startY+2*q*t*my+t*t*endY-5;
      }
      const title = a.name + ' to ' + b.name + ': ' +
        (interactive ? (finite(value) ? valueLabel(value) : 'Value unavailable') : (expr + (finite(value) ? ' = ' + num(value,4) : '')));
      if (options.onSelectTransition) {
        html += `<g data-diagram-from="${esc(a.id)}" data-diagram-to="${esc(b.id)}" tabindex="0" role="button" aria-label="${esc(title)}" style="cursor:pointer"><title>${esc(title)}</title><path d="${d}" fill="none" stroke="transparent" stroke-width="16" pointer-events="stroke"/>`;
      }
      html+=`<path d="${d}" fill="none" stroke="#8ba0ac" stroke-width="1.6" marker-end="url(#${id}-arrow)"><title>${esc(title)}</title></path>`;
      if(!dense)html+=`<text x="${lx}" y="${ly}" text-anchor="middle" fill="${MUTED}" font-size="10" stroke="#fff" stroke-width="4" paint-order="stroke">${esc(finite(value)?valueLabel(value):interactive?'—':shortened(expr,15))}</text>`;
      if (options.onSelectTransition) html += '</g>';
    });
    nodes.forEach((s,i)=>{
      const action = options.onSelectState
        ? ` data-diagram-state="${esc(s.id)}" tabindex="0" role="button" aria-label="Edit ${esc(s.name)}" style="cursor:pointer"` : '';
      html+=`<g${action}><rect x="${s.x-69}" y="${s.y-29}" width="138" height="58" rx="${s.death?5:25}" fill="${s.death?'#edf1f3':'#eef8fa'}" stroke="${s.death?'#718392':COLORS[i%COLORS.length]}" stroke-width="2"/><title>${esc(s.name)}${s.death?' (absorbing death state)':''}</title>`;
      html+=text(s.x,interactive&&!s.death?s.y+4:s.y-2,shortened(s.name,22),'text-anchor="middle" font-weight="600"');
      if(!interactive || s.death)html+=text(s.x,s.y+16,s.death?'Absorbing death':'State '+s.id,'text-anchor="middle" font-size="10" fill="'+MUTED+'"');
      html+='</g>';
    });
    if (interactive) {
      const caption = timeDependent ? '<p class="chart-note">Probabilities shown for the first cycle.</p>' : '';
      return `<div class="diagram-scroll simple-markov-diagram"><div style="max-width:${width}px">${html}</svg></div></div>${caption}`;
    }
    html+='</svg>';return `<div class="chart-toolbar"><span>State transition diagram</span><button type="button" data-download-svg="${id}">SVG ↓</button></div><div class="diagram-scroll" style="overflow:auto"><div style="width:${width}px;min-width:${width}px">${html}</div></div><p class="chart-note">First-cycle probabilities are shown where available. Time-dependent expressions may change later. ${dense?'Edge labels are hidden for clarity; inspect the transition matrix for values.':''}</p>`;
  }
  function treeSymbol(type,cx,cy) {
    const color=NODE_COLORS[type]||NODE_COLORS.chance;
    if(type==='decision')return `<rect data-node-symbol="decision" x="${cx-8}" y="${cy-8}" width="16" height="16" fill="${color}"/>`;
    if(type==='terminal')return `<path data-node-symbol="terminal" d="M${cx-8},${cy-9} L${cx+9},${cy} L${cx-8},${cy+9} Z" fill="${color}"/>`;
    if(type==='markov')return `<g data-node-symbol="markov"><circle cx="${cx}" cy="${cy}" r="11" fill="${color}"/><circle cx="${cx}" cy="${cy}" r="8" fill="none" stroke="#fff" stroke-width="1"/>`+text(cx,cy+3,'M','text-anchor="middle" font-size="8" font-weight="700" fill="#fff"')+'</g>';
    return `<circle data-node-symbol="chance" cx="${cx}" cy="${cy}" r="8" fill="${color}"/>`;
  }
  function treeDiagram(project,strategy,selectedId,options={}) {
    const root=strategy.tree;if(!root)return '<div class="empty-state">Add a tree root to begin.</div>';
    const nodes=[],edges=[],seen=new Set(),env=diagramEnvironment(project),readOnly=!!options.readOnly;let leaf=0,maxDepth=0,truncated=false;
    function visit(node,depth,parent){
      if(!node||seen.has(node)){truncated=true;return null;}seen.add(node);maxDepth=Math.max(maxDepth,depth);
      const item={node,depth,x:35+depth*280,y:0};nodes.push(item);if(parent)edges.push({from:parent,to:item});
      const children=(node.children||[]).map(c=>visit(c,depth+1,item)).filter(Boolean);
      item.y=children.length?(children[0].y+children[children.length-1].y)/2:55+(leaf++)*105;return item;
    }
    visit(root,0,null);const width=Math.max(700,48+(maxDepth+1)*280),height=Math.max(220,Math.max(1,leaf)*105+40),id='ml-diagram-'+(++serial);
    const resolved=new Map();
    nodes.forEach(item=>{const node=item.node;if(node.type!=='chance')return;const children=node.children||[],values=children.map(child=>String(child.prob).trim().toLowerCase()==='auto'?null:evaluate(child.prob,env));const residuals=children.map((child,i)=>String(child.prob).trim().toLowerCase()==='auto'?i:-1).filter(i=>i>=0);if(residuals.length===1&&values.every((v,i)=>i===residuals[0]||finite(v)))values[residuals[0]]=1-values.reduce((sum,v)=>sum+(finite(v)?Number(v):0),0);children.forEach((child,i)=>resolved.set(child,values[i]));});
    const hasMarkov=nodes.some(item=>item.node.type==='markov');
    const symbolDescription='Blue square: a decision between available options. Amber circle: an uncertain event whose outgoing probabilities must sum to one. Green triangle: a terminal outcome where that pathway ends.'+(hasMarkov?' Purple double circle marked M: a Markov process that follows a cohort over repeated cycles.':'');
    let html=svgStart(id,options.title||strategy.name+' decision tree',width,height,(readOnly?'Read-only comparison of all strategy trees. ':'Select a node to edit it. ')+symbolDescription+' Branch labels show conditional probabilities evaluated at base parameter values.');
    edges.forEach(e=>{const x1=e.from.x+206,y1=e.from.y,x2=e.to.x,y2=e.to.y,m=(x1+x2)/2;
      html+=`<path d="M${x1},${y1} C${m},${y1} ${m},${y2} ${x2},${y2}" fill="none" stroke="#9bafb9" stroke-width="1.5"><title>${esc(e.to.node.name||'Branch')}: ${esc(e.to.node.prob??'')}</title></path>`;
      if(e.from.node.type==='chance'){const value=resolved.get(e.to.node);html+=text(m,y2-9,finite(value)?num(value,4):shortened(e.to.node.prob??'0',13),'text-anchor="middle" font-size="10" fill="'+MUTED+'"');}
    });
    nodes.forEach(({node:n,x,y})=>{
      const selected=n.id===selectedId,fill=selected?'#def2f5':'#fff',stroke=selected?COLORS[0]:'#b7c7d0';
      const name=(n.pathway?n.pathway+' · ':'')+(n.name||n.type),costValue=evaluate(n.cost??0,env);
      const displayOnly=readOnly||n.id==='__comparison_display__';
      html+=`<g data-node-id="${esc(n.id)}" data-node-type="${esc(n.type)}" ${displayOnly?'':`tabindex="0" role="button" aria-label="Edit ${esc(name)}" style="cursor:pointer"`}><title>${esc(name)}. ${n.comparisonEvent?esc(n.comparisonEvent)+'. ':''}${n.type==='markov'?'Markov process. Additional entry cost: ':'Cost input: '}${esc(n.cost??0)}. Outcome input: ${esc(n.effect??0)}.</title><rect x="${x}" y="${y-39}" width="206" height="78" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${selected?2.5:1.5}"/>`;
      html+=treeSymbol(n.type,x+20,y-10);
      if(n.id==='__comparison_display__'){
        html+=nodeLabel(name,x+36,y-10)+text(x+12,y+13,(n.children||[]).length+' alternatives','font-size="10" fill="'+MUTED+'"')+text(x+12,y+27,'Initial decision','font-size="10" fill="'+MUTED+'"')+'</g>';return;
      }
      if(n.type==='markov'){
        const m=n.markovModel,cycles=m?.settings?.cycles,dt=m?.settings?.cycleLength;
        html+=nodeLabel(name,x+36,y-10)+text(x+12,y+13,(m?.states?.length||0)+' states · '+(cycles??'?')+' cycles','font-size="10" fill="'+MUTED+'"')+text(x+12,y+27,finite(cycles)&&finite(dt)?num(Number(cycles)*Number(dt),3)+' years of follow-up':'Configure Markov process','font-size="10" fill="'+MUTED+'"')+'</g>';return;
      }
      html+=nodeLabel(name,x+36,y-10)+text(x+12,y+13,n.comparisonEvent?shortened(n.comparisonEvent,31):'Cost: '+(finite(costValue)?num(costValue,3):shortened(n.cost??'0',23)),'font-size="10" fill="'+MUTED+'"');
      const effectValue=evaluate(n.effect??0,env),e=n.payoffMode==='utility'?(project.settings.outcome==='qalys'?`${n.utility??1} × ${n.years??1} years`:`${n.years??1} years`):(finite(effectValue)?num(effectValue,4):String(n.effect??0));
      const effectPrefix=project.settings.outcome==='qalys'?'QALYs: ':project.settings.outcome==='lifeYears'?'LY: ':/utility/i.test(outcome(project))?'Utility: ':'Outcome: ';
      html+=text(x+12,y+27,n.comparisonEvent?'Cost: '+(finite(costValue)?num(costValue,3):shortened(n.cost,11))+'  ·  '+effectPrefix+shortened(e,9):effectPrefix+shortened(e,22),'font-size="10" fill="'+MUTED+'"')+'</g>';
    });
    html+='<g data-node-legend="true" aria-label="Node symbols">';
    const symbols=[['decision','Decision',53],['chance','Chance event',203],['terminal','Terminal outcome',373]];
    if(hasMarkov)symbols.push(['markov','Markov cohort',565]);
    symbols.forEach(([type,label,x])=>{html+=treeSymbol(type,x,height-18)+text(x+19,height-14,label,'font-size="11" fill="'+INK+'"');});
    html+='</g></svg>';
    return `<div class="chart-toolbar"><span>${options.comparison||readOnly?'All strategies — complete decision tree':'Decision tree diagram'}</span><button type="button" data-download-svg="${id}">SVG ↓</button></div><div class="diagram-scroll" style="overflow:auto;max-height:640px"><div style="width:${width}px;min-width:${width}px">${html}</div></div><p class="chart-note">${options.comparison||readOnly?'The first square represents the choice between strategies. ':''}${readOnly?'Select an individual strategy in the direct editor to edit its nodes.':'Select a node to edit it.'} ${symbolDescription} Branch values are conditional probabilities; multiply them along a path for its overall probability. Scroll to inspect larger trees.${truncated?' A missing or repeated node was skipped. Review its branch in the editor.':''}</p>`;
  }
  function strategyChoiceDiagram(project) {
    const id='ml-diagram-'+(++serial),width=715,rowHeight=62;
    const rows=project.strategies.length,height=rows*rowHeight+64,mid=rows*rowHeight/2+8;
    let svg=svgStart(id,'Initial decision between cohort strategies',width,height,'Compare the strategies below using the same health states. Each strategy has its own transition diagram.');
    svg+=treeSymbol('decision',34,mid)+text(55,mid-3,'Initial decision','font-weight="600"')+
      text(55,mid+16,rows+' alternatives','fill="'+MUTED+'"');
    project.strategies.forEach((s,i)=>{
      const y=rowHeight*i+38;
      svg+=`<path d="M175,${mid} C223,${mid} 223,${y} 272,${y}" fill="none" stroke="#8c9ea8" stroke-width="1.5"/><g><title>${esc(s.name)}</title><rect x="272" y="${y-23}" width="392" height="47" rx="6" fill="#f1f7f8" stroke="#acbfc5"/>`+
        text(287,y+4,shortened(s.name,58),'font-weight="600"')+'</g>';
    });
    svg+='<g data-node-legend="true">'+treeSymbol('decision',34,height-20)+text(55,height-16,'Decision between strategies')+'</g></svg>';
    return `<div class="chart-toolbar"><span>Strategy comparison</span><button type="button" data-download-svg="${id}">SVG ↓</button></div><div class="diagram-scroll" style="overflow:auto"><div style="width:${width}px;min-width:${width}px">${svg}</div></div>`;
  }
  function renderModelDiagram(project,container,options={}) {
    if(!container)return;
    if(project.type!=='tree'){
      container.innerHTML='';
      if(project.strategies?.length>1){
        const choice=document.createElement('section');
        choice.className='model-comparison-decision';
        choice.innerHTML=strategyChoiceDiagram(project);
        container.appendChild(choice);
        connectDownloads(choice);
      }
      (project.strategies||[]).forEach(strategy=>{const section=document.createElement('section');section.className='model-comparison-strategy';const title=document.createElement('h3');title.textContent=strategy.name;section.appendChild(title);const diagram=document.createElement('div');section.appendChild(diagram);container.appendChild(section);renderDiagram(project,strategy,diagram);});
      return;
    }
    let comparisonTruncated=false;const sourceNodes=new Map();
    function duplicate(node,prefix,strategyId,seen=new Set()){
      if(!node||seen.has(node)){comparisonTruncated=true;return null;}seen.add(node);
      const id=prefix+node.id;sourceNodes.set(id,{nodeId:node.id,strategyId});
      return {...node,id,children:(node.children||[]).map(child=>duplicate(child,prefix,strategyId,seen)).filter(Boolean)};
    }
    const roots=(project.strategies||[]).map((strategy,index)=>{const node=duplicate(strategy.tree,'__cmp_'+index+'__',strategy.id);if(node){node.comparisonEvent=node.type==='chance'||node.type==='decision'?node.name:'';node.name=strategy.name;node.cost='('+String(strategy.initialCost||0)+') + ('+String(node.cost||0)+')';node.prob='1';}return node;}).filter(Boolean);
    const comparison={name:project.name||'Model',tree:{id:'__comparison_display__',name:project.decisionLabel||'Choose strategy',type:'decision',cost:'0',effect:'0',prob:'1',children:roots}};
    container.innerHTML=treeDiagram(project,comparison,null,{readOnly:!options.onSelectNode,comparison:true,title:(project.name||'Model')+' — complete decision tree'})+(comparisonTruncated?'<p class="chart-note">A missing or repeated node was skipped. Review its branch in the editor.</p>':'');
    if(options.onSelectNode)container.querySelectorAll('[data-node-id]').forEach(element=>{const source=sourceNodes.get(element.dataset.nodeId);if(!source)return;const select=()=>options.onSelectNode(source.nodeId,source.strategyId);element.addEventListener('click',select);element.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();select();}});});
    connectDownloads(container);
  }
  function renderDiagram(project,strategy,container,options={}) {
    if(!container)return;if(!strategy){container.innerHTML='<p>Select a strategy.</p>';return;}
    container.innerHTML=project.type==='markov'?markovDiagram(project,strategy,options):treeDiagram(project,strategy,options.selectedNodeId);
    if(options.onSelectNode)container.querySelectorAll('[data-node-id]').forEach(node=>{
      node.addEventListener('click',()=>options.onSelectNode(node.dataset.nodeId));
      node.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();options.onSelectNode(node.dataset.nodeId);}});
    });
    if (options.onSelectState || options.onSelectTransition) {
      const diagram = container.querySelector('svg');
      const select = event => {
        const item = event.target.closest('[data-diagram-state],[data-diagram-from]');
        if (!item) return;
        if (event.type === 'keydown') {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
        }
        if (item.hasAttribute('data-diagram-state')) options.onSelectState(item.dataset.diagramState);
        else options.onSelectTransition(item.dataset.diagramFrom,item.dataset.diagramTo);
      };
      diagram?.addEventListener('click',select);
      diagram?.addEventListener('keydown',select);
    }
    connectDownloads(container);
  }
  global.ModelCharts={studentTree,renderResults,renderSensitivity,renderDiagram,renderModelDiagram,hasPatientCounts,tableRows,escape:esc};
})(typeof window!=='undefined'?window:globalThis);
