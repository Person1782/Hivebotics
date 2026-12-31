'use strict'

// Coordinates are real plan centimeters. The same model has two displays.
// The projection is invertible, so moving a piece works in either view.
const FloorPlan = (() => {
  const {FIXTURES,clear,mix,expand}=Planner
  const blue='#2852ed', red='#cd431e', green='#09715b'
  const iso='matrix(.95106 .21117 -.30902 .64958 0 0)'
  const inverse='matrix(.95106 -.30902 .45222 1.39249 0 0)'
  function frame(flat,layout){
    if(!layout)return flat?'-45 -34 480 399':'-140 -62 562 399'
    const {w,h,side}=layout
    const l=side===1?68:43,r=side===3?68:43
    return flat?[-l,-39,w+l+r,h+80].join(' '):
      [-.30902*h-l-7,-72,.95106*w+.30902*h+l+r+14,.21117*w+.64958*h+127].join(' ')
  }
  const lift=(h,flat)=>flat?'':'translate('+(-.45222*h)+' '+(-1.39249*h)+')'
  const tag=(x,y,s,n,color,extra='')=>`<text x="${x}" y="${y}" font-size="${n}" text-anchor="middle" dominant-baseline="central" fill="${color}" ${extra.includes('font-weight')?'':'font-weight="620"'} ${extra}>${s}</text>`
  const box=(x,y,w,h,fill,r=0,extras='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${extras}/>`
  const pts=path=>path.map(p=>[p.x,p.y].join(',')).join(' ')
  const billboard=(x,y,flat,inner)=>`<g transform="translate(${x} ${y}) ${flat?'':inverse}">${inner}</g>`
  function defs(){
    const grad=(id,start,end,horizontal=false)=>`<linearGradient id="${id}" x2="${horizontal?1:0}" y2="${horizontal?.15:1}"><stop stop-color="${start}"/><stop offset="1" stop-color="${end}"/></linearGradient>`
    return `<defs>
      ${grad('tileLight','#e1e6eb','#f8f9fb')}
      ${grad('porcelain','#ffffff','#e2e9f0')}
      ${grad('bowl','#aab8c7','#fff')}
      ${grad('chrome','#586e82','#eff6ff',true)}
      ${grad('side','#c8d1dc','#8e9fb2')}
      ${grad('front','#eff3f7','#c9d3de')}
      ${grad('base','#97a7b7','#7f90a6')}
      ${grad('robotTop','#5786ff','#183ce0')}
      ${grad('robotWall','#193799','#0c247e',true)}
      ${grad('shade','#152e5033','#53698300')}
      <pattern id="tile" width="30" height="30" patternUnits="userSpaceOnUse">
        <path d="M0 30V0H30" fill="none" stroke="#fff" stroke-width="1.1"/>
        <path d="M30 0V30H0" fill="none" stroke="#bec8d0" stroke-width="1.05"/>
      </pattern>
      <pattern id="stripes" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M-2 2L2-2M0 6L6 0M4 8L8 4" stroke="#97a9be" stroke-width="1.2"/></pattern>
      <filter id="slabBlur" x="-40%" width="180%" y="-60%" height="240%"><feGaussianBlur stdDeviation="10"/></filter>
      <filter id="soft" x="-60%" width="220%" y="-60%" height="220%"><feGaussianBlur stdDeviation="2.1"/></filter>
    </defs>`
  }

  // Build the exposed faces of a rectangular solid, then lay its lid on top.
  function block(x,y,w,d,h,top,side,front,flat,edge='#ffffffaa'){
    const l=flat?0:-.45222*h,t=flat?0:-1.39249*h
    return `<g>
      ${flat?'':`<path d="M${x+w} ${y}l${l} ${t}v${d}l${-l} ${-t}Z" fill="${side}"/>
      <path d="M${x} ${y+d}l${l} ${t}h${w}l${-l} ${-t}Z" fill="${front}"/>`}
      ${box(x+l,y+t,w,d,top,0,`stroke="${edge}" stroke-width=".55"`)}</g>`
  }
  function depth(x,y,w,d,h,color,r=3){
    return box(x+h*.26,y+h*.44,w,d,color,r,'filter="url(#soft)" pointer-events="none"')
  }
  function wall(b,h,flat){
    const {x,y,w,h:d}=b
    const cap=flat?'#5e7086':'#fdfefe'
    return block(x,y,w,d,h,cap,'url(#side)','url(#front)',flat,flat?'#596a80':'#c4cfdb')+
      (flat?'':`<path d="M${x} ${y+d}h${w}M${x+w} ${y}v${d}" fill="none" stroke="#617a9344" stroke-width=".9"/>`)
  }
  function toilet(x,flat){
    return `<g transform="translate(${x} 0)">
      ${depth(-20,4,41,61,12,'#2437504a',13)}
      ${block(-19,1,38,16,22,'#fbfdff','#9cabbc','#d4dee9',flat)}
      <g transform="${lift(22,flat)}">
        ${box(-18,2,36,14,'url(#porcelain)',2,'stroke="#afbecb" stroke-width=".65"')}
        <ellipse cy="9" rx="3.8" ry="2.5" fill="url(#chrome)" stroke="#738494" stroke-width=".5"/>
      </g>
      ${flat?'':'<path d="M-16 17L-10 52Q-9 63 4 63Q18 62 18 45L12 21Z" fill="url(#side)"/>'}
      <g transform="${lift(12,flat)}">
        <path d="M-13 18Q-24 24 -20 46Q-17 65 0 66Q17 65 20 46Q24 24 13 18Z" fill="#a4b2c2"/>
        <path d="M-13 16Q-24 22 -20 44Q-17 63 0 64Q17 63 20 44Q24 22 13 16Z" fill="url(#porcelain)" stroke="#acbcc9" stroke-width=".6"/>
        <path d="M-11 20Q-20 26 -17 43Q-15 60 0 61Q15 60 17 43Q20 26 11 20Z" fill="white" stroke="#c2ceda" stroke-width=".9"/>
        <ellipse cy="40" rx="12.7" ry="16.7" fill="url(#bowl)" stroke="#dce1e6" stroke-width="1.8"/>
        <ellipse cy="42" rx="8.8" ry="10" fill="#dae6ef"/>
        <path d="M-9 18H9" stroke="#91a1b1" stroke-width="2.3" stroke-linecap="round"/>
      </g></g>`
  }
  function sink({id,x,y,w,h},flat){
    // Keep the whole projected counter inside the obstacle used by the solver.
    // Inset the pedestal by the projected rise so the lip starts at the aisle edge.
    const rise=flat?0:7
    const dx=.45222*rise,dy=1.39249*rise
    const topWidth=w-dx,topDepth=h-dy
    return `<g data-sink="${id}" transform="translate(${x} ${y})">
      ${depth(3,5,w-7,h-8,5,'#24375037')}
      ${block(dx,dy,topWidth,topDepth,rise,'#fff','url(#side)','url(#front)',flat,'#a8b6c6')}
      <g transform="translate(${topWidth/2} 0) scale(${topWidth/92} ${topDepth/50})">
        ${box(-33,4,66,36,'#e1e8ee',9)}
        ${box(-31,5,62,33,'url(#bowl)',8,'stroke="#b2c1cf" stroke-width=".5"')}
        ${box(-26,10,52,26,'url(#porcelain)',7)}
        <circle cy="23" r="2.6" fill="#8594a5" stroke="#fff" stroke-width=".7"/>
        <circle cx="-9" cy="44" r="2.1" fill="url(#chrome)" stroke="#8191a2" stroke-width=".6"/>
        <circle cx="9" cy="44" r="2.1" fill="url(#chrome)" stroke="#8191a2" stroke-width=".6"/>
        <path d="M0 43v-13" stroke="#8494a9" stroke-linecap="round" stroke-width="6"/>
        <path d="M0 43v-13" stroke="url(#chrome)" stroke-linecap="round" stroke-width="4.3"/>
      </g>
    </g>`
  }
  // Both layers turn around the robot center. Height stays vertical in the cutaway.
  function robot(flat,angle=0){
    return `<g data-rotor transform="rotate(${angle})">
      ${depth(-22,-34,44,68,5,'#10224d50',8)}
      ${box(-23,-37.5,46,75,'#152c71',8)}
      ${box(-22,-37.5,44,73,'url(#robotWall)',8)}
      <path d="M-18 -22h36M-18 18h36" stroke="#142034" stroke-width="10" stroke-linecap="round"/>
    </g>
    <g transform="${lift(3,flat)}"><g data-rotor transform="rotate(${angle})">
        ${box(-21,-36,42,70,'#0e2c93',7)}
        ${box(-21,-37,42,69,'url(#robotTop)',7,'stroke="#aecfff" stroke-width=".7"')}
        ${box(-15,-33,30,9,'#0a1d41',4)}
        <path d="M-10 -29h13" stroke="#6787ad" stroke-width="1.6" stroke-linecap="round"/><circle cx="10" cy="-29" r="2" fill="#6cfdff"/>
        <path d="M-19 19h38M-18 -19h36" stroke="#15308e" stroke-width="1"/>
        <circle cy="1" r="15" fill="#102a83"/><circle cy="-1.5" r="15" fill="url(#porcelain)" stroke="#cfdbed" stroke-width=".5"/>
        <circle cy="-1.5" r="10.5" fill="#1c3357"/><circle cy="-2.8" r="8" fill="url(#robotTop)"/>
        <circle cy="-3" r="4" fill="#183886"/>
        <path d="M-8 24H8M-8 27H8" stroke="#91b1ff" stroke-linecap="round" stroke-width="1.2"/>
      </g></g>`
  }
  const kit={
    cart:['A','#ffbf32','#c16a0a','#e79112','#513006'],
    bin:['B','#596579','#273443','#394457','#fff'],
    recycle:['C','#31ad96','#146958','#14816b','#fff']
  }
  function piece(b,flat){
    const {w,h,id}=b
    const [defaultLetter,top,side,front,ink]=kit[id]
    const letter=b.letter??defaultLetter
    const cart=id==='cart',e=cart?16:14
    return `${depth(0,0,w,h,flat?2:e,'#12274557',3)}
      ${!flat&&cart?[5,w-5].map(x=>billboard(x,h-2,flat,'<circle r="3" fill="#303846"/><circle r="1.3" fill="#adb8c8"/>')).join(''):''}
      <g transform="${lift(cart?3:0,flat)}">${block(0,0,w,h,cart?e-3:e,top,side,front,flat,side)}</g>
      ${flat?'':`<g transform="${lift(e-2,false)}">
        <path d="M0 ${h}h${w}v-${h}" stroke="${side}" stroke-width="1.1" fill="none"/>
        <path d="M2 ${h+1.5}h${w-4}" stroke="#fff" opacity=".28" stroke-width=".8"/>
      </g>`}
      <g transform="${lift(e,flat)}">
        ${box(.8,.8,w-1.6,h-1.6,top,2,'stroke="#ffffff70" stroke-width="1"')}
        ${cart?`<path d="M3 4v${h-8}M${w-3} 4v${h-8}" stroke="#474749" stroke-linecap="round" stroke-width="3.3"/>
          ${box(6,3,w-12,h-6,'#ffcd56',1.5,'stroke="#df8c13" stroke-width="1.5"')}
          <path d="M9 5h${w-18}M9 ${h-5}h${w-18}" stroke="#ffeb9c" stroke-width="1.5"/>
          ${flat?'':`<path d="M3 6l-2 -6v${h-12}l2 6" stroke="#434b59" stroke-linejoin="round" stroke-width="2.7" fill="none"/>
          <path d="M1 1v${h-14}" stroke="#a6b1c1" stroke-width=".8"/>`}`:
          `${box(w*.2,3,w*.6,3.4,side,1.5)}
          <path d="M${w*.26} ${h-3}h${w*.48}" stroke="${side}" stroke-width="1.4"/>`}
        ${tag(w/2,h/2+.6,letter,Math.min(17,h*.48,w*.56),ink,'font-weight="780"')}
      </g>`
  }
  function thumbnail(b){
    const isCart=b.id==='cart'
    return `<svg class="mini" viewBox="-18 -14 58 54" aria-hidden="true"><g transform="matrix(.88 .41 -.52 .63 ${isCart?1:7} 3)">${piece({id:b.id,letter:b.letter,w:isCart?42:30,h:29},false)}</g></svg>`
  }
  function equipment(items,zones,flat,print,selected,trial){
    const after=!!zones
    const outlines=zones?zones.map(({x,y,w,h},i)=>{
      const highlight=trial?.i===i
      const color=highlight?'#006a4f':'#078063'
      const corner=Math.min(w,h)*.23
      return `<g class="parking" data-zone="${i}" transform="translate(${x} ${y})">
        ${box(0,0,w,h,highlight?'#60dbac73':'#50cf9f42',1,`stroke="${color}" stroke-width="1" stroke-dasharray="3 2"`)}
        <path d="M0 ${corner}V0h${corner} M${w-corner} 0H${w}v${corner} M${w} ${h-corner}V${h}h-${corner} M${corner} ${h}H0v-${corner}" stroke="${color}" fill="none" stroke-width="${highlight?3:2.2}"/>
        </g>`
    }).join(''):''
    const pieces=items.map((b,i)=>({b,i})).sort((a,b)=>a.b.y-b.b.y).map(({b,i})=>{
      const {x,y,w,h}=b
      const lock=b.locked?billboard(w,0,flat,`<circle r="7.6" fill="#202d3e"/><path d="M-2.5 0v-2a2.5 2.5 0 0 1 5 0v2" stroke="white" fill="none"/><rect x="-3.6" y="-1" width="7.2" height="5.2" rx="1" fill="white"/>`):''
      const outside=trial?.i===i&&!trial.inside
      const sel=!print&&i===selected?box(-3,-3,w+6,h+6,'none',3,`stroke="${outside?'#cb4d26':after?'#01845b':'#2852ed'}" stroke-width="1.7"`):''
      return `<g data-piece="${i}" class="piece ${!b.locked&&!print?'mobile':''}" transform="translate(${x} ${y})">
        <title>${b.label} (${w} × ${h} cm)${b.locked?' locked':''}</title>
        ${sel}${piece(b,flat)}${lock}${box(0,0,w,h,'transparent')}
      </g>`
    }).join('')
    let guide=''
    if(trial&&!trial.inside){
      const a=items[trial.i],b=trial.dest
      const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)
      if(d>13){
        // Project the displacement on the ground between corresponding corners.
        const x=a.x+(dx>0?a.w:dx<0?0:a.w/2),y=a.y+(dy>0?a.h:dy<0?0:a.h/2)
        const arrow=`M0 0H${d-2} M${d-7} -4l5 4-5 4`
        guide=`<g pointer-events="none" transform="translate(${x} ${y}) rotate(${Math.atan2(dy,dx)*180/Math.PI})" fill="none" stroke-linejoin="round" stroke-linecap="round">
          <path d="${arrow}" stroke="white" stroke-width="5"/>
          <path d="${arrow}" stroke="#00694e" stroke-width="2.7"/></g>`
      }
    }
    return outlines+pieces+guide
  }
  function routeInfo(result,after,items,index){
    const table=after?result.after:result.now
    const actual=table.paths[index]
    const blocked=!actual.length
    const route=blocked?result.baseline.paths[index]:actual
    if(!route.length)return {route,travel:[],blocked,structural:true}
    if(!blocked)return {route,travel:route,blocked}
    const obstacles=after?items.map(b=>expand(b,result.pad)):items
    const start=route[0]
    if(!clear(start,start,obstacles))return {route:[],travel:[],blocked,door:true}
    const travel=[start]
    for(const end of route.slice(1)){
      const prev=travel.at(-1)
      if(clear(prev,end,obstacles)){travel.push(end);continue}
      // A diagonal or rotating segment can hit an obstacle between two
      // clear endpoints. Stop on the safe side of the first contact.
      let low=0,high=1
      for(let j=0;j<14;j++){
        const mid=(low+high)/2
        if(clear(prev,mix(prev,end,mid),obstacles))low=mid
        else high=mid
      }
      if(low>0)travel.push(mix(prev,end,low))
      return {route,travel,blocked}
    }
    // Equipment can block the final reach between a stop and the fixture.
    return {route,travel,blocked}
  }

  function fixtures(mask,target,flat,print){
    return FIXTURES.map((f,i)=>{
      const wc=f.dir===1,pass=!!(mask&(1<<i)),color=pass?green:red
      const y=wc?84:flat?293:325,selected=i===target&&!print
      const width=wc?61:55
      const badge=`<g class="flag">
        ${box(-width/2,-9,width,18,'#1c2c461f',5,'filter="url(#soft)"')}
        ${box(-width/2,-10,width,18,'#fff',5,`stroke="${selected?blue:'#cad2dc'}" stroke-width="${selected?1.3:.55}"`)}
        <g transform="translate(${11-width/2} -1)">
        <circle r="5.5" fill="${color}"/>
        <path d="${pass?'M-2.5 0l1.8 2L2.7-2':'M-2-2l4 4M-2 2l4-4'}" fill="none" stroke="white" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.4"/></g>
        ${tag(6,-1,f.label,9.8,'#202532')}
      </g>`
      return `<g data-index="${i}" aria-label="${f.label} ${pass?'reachable':'blocked'}">
        ${box(f.x-36,wc?0:270,72,wc?99:50,'transparent')}
        ${billboard(f.x,y,flat,badge)}
      </g>`
    }).join('')
  }
  function routeLines(info){
    const {route,travel,blocked}=info
    if(!route.length)return ''
    const end=route.at(-1),p=travel.at(-1)
    const line=(a,c,width,dash='')=>`<polyline points="${pts(a)}" fill="none" stroke="${c}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="${dash}"/>`
    return line(route,'#ffffffd0',6)+(blocked?line(route,'#ed613f',3.25,'4 6'):'')+line(travel,blue,3.5)+
        `<circle cx="${end.x}" cy="${end.y}" r="6.7" fill="white" stroke="${blocked?red:blue}" stroke-width="2.1"/>
        <circle cx="${end.x}" cy="${end.y}" r="3.5" fill="${blocked?red:blue}"/>`+
        (blocked?`<g transform="translate(${p.x} ${p.y})"><circle r="10" fill="${red}" stroke="white" stroke-width="1.5"/>
          <path d="M-3.5 -3.5l7 7M-3.5 3.5l7-7" stroke="white" stroke-linecap="round" stroke-width="2.2"/></g>`:'')
  }
  function dimension(x1,y1,x2,y2,label,flat){
    const a=flat?x1:x1*.95106-y1*.30902,b=flat?y1:x1*.21117+y1*.64958
    const c=flat?x2:x2*.95106-y2*.30902,d=flat?y2:x2*.21117+y2*.64958
    const len=Math.hypot(c-a,d-b)
    return `<g class="dimension" transform="translate(${a} ${b}) rotate(${Math.atan2(d-b,c-a)*180/Math.PI})">
      <path d="M0 -3v6M0 0H${len/2-24}M${len/2+24} 0H${len}M${len} -3v6" stroke="#97a3b0" stroke-width=".6" fill="none"/>
      ${tag(len/2,0,label,9.4,'#647180','font-weight="575"')}</g>`
  }
  // Use the same unprojected rectangles in the editor, simulation and printout.
  function part(b,flat){
    const {x,y,w,h,type,side}=b
    if(type==='wall')return wall(b,flat?0:5,flat)
    if(type==='outer')return wall(b,y<0?22:7,flat)
    const width=side%2?h:w,depth=side%2?w:h
    const shape=type==='wc'?
      `<g transform="scale(${width/44} ${depth/66})">${toilet(0,true)}</g>`:
      sink({id:b.id,x:-width/2,y:0,w:width,h:depth},flat||side!==2)
    return `<g transform="translate(${x+w/2} ${y+h/2}) rotate(${side*90+(type==='wc'?0:180)}) translate(0 ${-depth/2})">${shape}</g>`
  }

  function threshold(layout){
    const {side,offset,opening,w,h}=layout
    const x=side%2?side===1?0:w:offset,y=side%2?offset:side===0?h:0
    return `<path d="M${x} ${y}${side%2?'v':'h'}${opening}" stroke="#63798c" stroke-width="1.2" stroke-dasharray="3 3"/>`
  }
  function customMap({planner,result,after,target,info,items,room,selected,flat,print,parking,trial,showPath}){
    const {w,h,side}=room.layout
    const {entry,targets,parts,door}=planner
    const mask=(after?result.after:result.now).mask
    const meter=n=>(n/100).toFixed(2)+' m'
    const dimY=side===2?h+25:flat?-23:-53,dimX=side===1?w+29:-29
    const flags=targets.map((b,i)=>{
      const pass=!!(mask&(1<<i)),selected=i===target&&showPath&&!print
      const label=b.code
      // Cap responsive label magnification when two fixtures are close.
      let fit=2
      for(const other of targets){
        if(other===b)continue
        const dx=other.x+other.w/2-b.x-b.w/2,dy=other.y+other.h/2-b.y-b.h/2
        const u=flat?dx:.95106*dx-.30902*dy,v=flat?dy:.21117*dx+.64958*dy
        fit=Math.min(fit,Math.max(Math.abs(u)/42,Math.abs(v)/20))
      }
      const badge=`<g class="flag" style="--fit:${fit}">
        ${box(-20,-9,40,18,'white',5,`stroke="${selected?blue:'#aab7c6'}" stroke-width="${selected?1.5:.7}"`)}
        <circle cx="-10" r="5.4" fill="${pass?green:red}"/>
        <path transform="translate(-10)" d="${pass?'M-2.5 0l1.8 2L2.7-2':'M-2-2l4 4M-2 2l4-4'}" fill="none" stroke="white" stroke-linecap="round" stroke-width="1.4"/>
        ${tag(6,0,label,10,'#202532')}
      </g>`
      return `<g data-index="${i}" aria-label="${b.label} ${pass?'reachable':'blocked'}"><title>${b.label}</title>
        ${box(b.x,b.y,b.w,b.h,'transparent')}
        ${billboard(b.x+b.w/2,b.y+b.h/2,flat,badge)}</g>`
    }).join('')
    const approach=door.at(-14),caption=door.at(side%2?-42:-30)
    const drawing=`${defs()}
      ${dimension(0,dimY,w,dimY,meter(w),flat)}
      ${dimension(dimX,h,dimX,0,meter(h),flat)}
      <g id="plane" transform="${flat?'':iso}">
        ${print?'':box(-3,12,w+12,h+14,'#2c405335',6,'filter="url(#slabBlur)"')}
        <g transform="${lift(-10,flat)}">${block(-6,-6,w+12,h+12,10,'url(#tileLight)','url(#base)','url(#side)',flat,'#acbdcd')}</g>
        ${box(0,0,w,h,'url(#tile)')}
        ${box(0,0,w,22,'url(#shade)')}
        ${Planner.reserved(room).map(b=>box(b.x,b.y,b.w,b.h,'url(#stripes)',1,'stroke="#94a2b9" stroke-width=".6" opacity=".63"')).join('')}
        ${parts.filter(b=>b.type!=='threshold').map(b=>part(b,flat)).join('')}
        ${threshold(room.layout)}
        ${print||!showPath||info.door?'':routeLines(info)}
        ${equipment(items,parking,flat,print,selected,trial)}
        ${print||info.door?'':`<g id="driver" transform="translate(${entry.x} ${entry.y})" aria-hidden="true" pointer-events="none">${robot(flat,entry.angle)}</g>`}
        ${flags}
        <path transform="translate(${approach.x} ${approach.y}) rotate(${entry.angle})" d="M0 5v-9m-4 4 4-4 4 4" stroke="#516174" stroke-width="1.5" fill="none"/>
        ${billboard(caption.x,caption.y,flat,tag(0,0,'Entrance',10,'#4c5b6a','class="entry"'))}
      </g>`
    return print?drawing.replaceAll('id="','id="paper-').replaceAll('url(#','url(#paper-'):drawing
  }

  function illustrate({planner,result,after,target,info,items,room,selected,flat,print=false,zones:parking,trial,showPath=true}){
    const mask=(after?result.after:result.now).mask
    if(room.layout)return customMap({planner,result,after,target,info,items,room,selected,flat,print,parking,trial,showPath})
    const parts=planner.parts
    const transform=flat?'':iso
    const dividers=parts.filter(b=>b.id.startsWith('divider'))
    const jambs=parts.filter(b=>b.type==='jamb')
    const byId=id=>parts.find(b=>b.id===id)
    const partitionHeight=31
    const zones=Planner.reserved(room).map(b=>box(b.x,b.y,b.w,b.h,'url(#stripes)',1,'stroke="#94a2b9" stroke-width=".6" opacity=".63"')).join('')
    const drawing=`${defs()}
      ${dimension(0,flat?-23:-65,390,flat?-23:-65,'3.90 m',flat)}
      ${dimension(flat?-29:-35,320,flat?-29:-35,0,'3.20 m',flat)}
      <g id="plane" transform="${transform}">
        ${print?'':box(-3,12,402,334,'#2c405335',6,'filter="url(#slabBlur)"')}
        ${print?'':box(-4,2,402,337,'#24466a29',4,'filter="url(#soft)"')}
        <g transform="${lift(-10,flat)}">
          ${block(-6,-6,402,332,10,'url(#tileLight)','url(#base)','url(#side)',flat,'#acbdcd')}
        </g>
        ${box(0,0,390,320,'url(#tile)')}
        ${box(0,0,390,22,'url(#shade)')}
        ${[0,133,263].map(x=>`<g transform="translate(${x} 0) matrix(0 1 1 0 0 0)">${box(0,0,146,18,'url(#shade)')}</g>`).join('')}
        ${flat?'':[...dividers,...jambs].map(b=>depth(b.x,b.y,b.w,b.h,14,'#4d63783d',0)).join('')}
        ${zones}
        ${wall(byId('north'),31,flat)}
        ${[65,195,325].map(x=>toilet(x,flat)).join('')}
        ${dividers.map(b=>wall(b,partitionHeight,flat)).join('')}
        ${jambs.map(b=>wall(b,26,flat)).join('')}
        ${parts.filter(b=>b.type==='sink').map(b=>sink(b,flat)).join('')}
        ${['west','east'].map(id=>wall({...byId(id),h:147},31,flat)+wall({...byId(id),y:147,h:179},8,flat)).join('')}
        ${['southL','southR'].map(id=>wall(byId(id),6,flat)).join('')}
        <path d="M20 321h100" stroke="#63798c" stroke-width="1.2" stroke-dasharray="3 3"/>
        ${planner.gaps.map((gap,i)=>result.baseline.mask&(1<<i)?'':`<g transform="translate(${FIXTURES[i].x} 143)">
          <path d="M${-gap/2} 0h${gap}" stroke="${red}" stroke-dasharray="3 2" stroke-width="2"/>
          ${billboard(0,-11,flat,tag(0,0,gap+' cm',10,red,'stroke="white" stroke-width="3" paint-order="stroke"'))}</g>`).join('')}
        ${print||!showPath?'':info.door?billboard(70,297,flat,tag(0,0,'Entry blocked',10,red,'stroke="white" stroke-width="3" paint-order="stroke"')):routeLines(info)}
        ${equipment(items,parking,flat,print,selected,trial)}
        ${print||info.door?'':`<g id="driver" transform="translate(70 280)" aria-hidden="true" pointer-events="none">${robot(flat)}</g>`}
        ${fixtures(mask,showPath?target:-1,flat,print)}
        <path d="M70 335v-9m-4 4 4-4 4 4" stroke="#516174" stroke-width="1.5" fill="none"/>
        ${billboard(70,flat?345:353,flat,tag(0,0,'Entrance',10,'#4c5b6a','class="entry"'))}
      </g>`
    return print?drawing.replaceAll('id="','id="paper-').replaceAll('url(#','url(#paper-'):drawing
  }
  return {illustrate,routeInfo,frame,thumbnail,defs,part,piece,threshold}
})()
