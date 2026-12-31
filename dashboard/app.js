'use strict'

{
  const {STEP,count,clamp,roomPlanner,placementSearch,moved,validLayout}=Planner
  let targets,total,allMask
  const fixtures=mask=>targets.filter((_,i)=>mask&(1<<i))
  const {illustrate,routeInfo}=FloorPlan

  const $=s=>document.querySelector(s)
  const icon=id=>`<svg class="icon" aria-hidden="true"><use href="#ui-${id}"/></svg>`
  for(const el of document.querySelectorAll('[data-i]'))el.outerHTML=icon(el.dataset.i)
  const map=$('#floorplan'),reduced=window.matchMedia('(prefers-reduced-motion: reduce)')
  const set=(id,html)=>{$('#'+id).innerHTML=html}
  const pressed=(id,val)=>$('#'+id).setAttribute('aria-pressed',String(val))
  const join=mask=>new Intl.ListFormat('en').format(fixtures(mask).map(f=>f.label))
  const number=(n,s)=>n+' '+s+(n===1?'':'s')
  const snap=v=>Math.round(v/STEP)*STEP
  let flat=false
  const updateHint=msg=>set('hint',msg)
  let room,planner,result,now,plan,after=false,target=2,info,drag,playback=null,rev=0,selected=-1
  // A trial lives beside the approved plan. It never edits the starting
  // equipment, the optimizer's result, or the printable floor markings.
  let trial=null,showPath=true
  const parking=()=>(plan.parking??=Planner.parkingPlan(room,planner,plan))
  const where=()=>after?(trial?.items??plan.items):room.items
  const shown=()=>after?(trial?.route??plan.route):now
  const enabled=()=>room.items.filter(b=>!b.locked).length

  function moveText(a,b){
    if(a.locked)return 'Fixed in place'
    const x=b.x-a.x,y=b.y-a.y
    return [x&&(Math.abs(x)+' cm '+(x>0?'right':'left')),y&&(Math.abs(y)+' cm '+(y>0?'down':'up'))].filter(Boolean).join(', ') || 'Leave in place'
  }
  function lockGraphic(locked){
    return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><rect x="4" y="10.5" width="16" height="11" rx="2.5"/>
      <path d="M7 10V7a5 5 0 0 1 10 0${locked?'v3.5':''}M12 15v2"/></svg>`
  }
  const sizeText=z=>z.w+' × '+z.h+' cm'
  function renderMap(print=false){
    const proposed=print||after
    const items=print?plan.items:where()
    const zones=proposed?parking().zones:null
    const display={now,after:print?plan.route:shown(),baseline:planner.baseline,pad:trial?0:room.pad}
    if(!print)info=routeInfo(display,proposed,items,target)
    const artwork=illustrate({planner,result:display,after:proposed,target,info,print,
      items,room,selected,flat:flat||print,showPath,zones,trial:print?null:trial})
    if(print)return artwork
    map.setAttribute('viewBox',FloorPlan.frame(flat,room.layout))
    map.innerHTML=artwork
    $('#target').value=String(target)
    $('#play').disabled=info.travel.length<2
    pressed('before',!after);pressed('after',after)
    if(playback){routeControls();return}
    const note=drag&&!after?'Release to update the parking plan.':
      trial?trial.inside?'Inside the marked zone. All planned routes stay open.':
        trial.reserved?'This spot overlaps a striped area.': 'The other items stay at their planned positions.':
      !room.items.length?'Select a fixture to preview its route.':
      after?enabled()?'Keep items inside the green boxes. Drag one to test a return.':'All items are locked. Switch to Current to unlock them.':
      info.structural?'This fixture has no route even with the equipment removed.':
      info.door?'The entrance is blocked.':
      enabled()?'Drag equipment to test another position.':'Unlock an item to try a different position.'
    updateHint(icon(after?'square-dashed':'move')+note)
  }
  function equipmentRows(){
    set('zoneLabel',after?'Width × depth':'Keep fixed')
    set('equipment',room.items.map((b,i)=>{
      const active=trial?.i===i
      const msg=active?(trial.inside?'Inside its box':moveText(trial.items[i],trial.dest)+' to box'):
        plan?moveText(b,plan.items[i]):b.w+' × '+b.h+' cm'
      const size=after?sizeText(parking().zones[i]):''
      const label=after?`${b.label}, ${size} return box. ${b.locked?'Fixed in place':'Test position'}`:`Select ${b.label} on the starting map`
      return `<div class="partrow${active?' testing':''}">
        <button class="choose" data-choose="${i}" aria-label="${label}" ${after&&b.locked?'disabled':''}>
          ${FloorPlan.thumbnail(b)}<span><strong>${b.label}</strong><small>${msg}</small></span>
          ${after?`<span class="size">${size}</span>`:''}
        </button>
        ${after?'':`<button class="locker" data-lock="${i}" title="${b.locked?'Unlock':'Lock'} ${b.label}" aria-label="Lock ${b.label} in place" aria-pressed="${b.locked}">${lockGraphic(b.locked)}</button>`}
      </div>`
    }).join(''))
  }
  function describeTrial(){
    const {i,items,inside,lost,route,reserved,dest}=trial
    const b=items[i],n=count(route.mask),item=b.label.toLowerCase()
    const title=inside?b.label+' in place':lost?number(count(lost),'route')+' lost':b.label+' outside zone'
    const outcome=lost?(n?`Only ${n} of ${total} fixtures in reach.`:'No fixtures in reach.'):reserved?'This blocks a reserved area.':'The planned fixtures are still in reach.'
    set('headline',title)
    set('story',inside?`The ${item} fits inside its box. The original parking plan still works.`:
      `${outcome} Move the ${item} ${moveText(b,dest)} to fit it back in its box.`)
    set('apply',icon(inside?'replay':'switch')+(inside?'Back to parking plan':`Return ${item} to box`))
  }
  function priority(){
    const misses=parking().misses.filter(m=>!m.occupied&&m.lost)
      .sort((a,b)=>count(b.lost)-count(a.lost))
    const worst=misses[0]
    if(!worst||(misses[1]&&count(misses[1].lost)===count(worst.lost)))return ''
    const item=plan.items[worst.i].label.toLowerCase()
    return `Check the ${item} first. Leaving it in its old spot puts ${number(count(worst.lost),'fixture')} out of reach.`
  }

  function describe(){
    const mask=shown().mask,n=count(mask)
    const blocked=total-n
    const title=blocked?number(blocked,'fixture')+' blocked':total===1?'1 fixture in reach':`All ${total} fixtures in reach`
    set('headline',title)
    $('#guide').disabled=$('#apply').disabled=!plan
    $('#after').disabled=!plan||!room.items.length
    $('.advice').hidden=!room.items.length
    equipmentRows()
    const summary=msg=>set('story',msg)
    if(!result){
      summary(drag?'The floor plan updates as you drag. Release to update the parking plan.':'Finding places for equipment…')
      set('apply','Finding a layout…')
      set('actionLabel','Equipment')
      return
    }
    const {best,budgets}=result
    const fixed=planner.baseline.mask&~result.limit
    const structural=allMask&~planner.baseline.mask
    if(!plan){
      summary('No matching layout found. Check locked items, reserved areas and the placement allowance.')
      set('apply','No matching layout')
    }else{
      const gained=plan.mask&~now.mask
      const benefit=gained?`Moving ${number(plan.k,'item')} opens ${number(count(gained),'more route')}.`:''
      if(!room.items.length)summary(blocked?join(structural)+' cannot be reached. Check clearances or rotate the fixture in Edit room.':'Select a fixture to play its route. Use Edit room to add equipment.')
      else if(after){
        if(plan.score===total)summary(priority()||'Every route stays open while equipment stays inside the green boxes.')
        else if(structural)summary(join(structural)+' cannot be reached even without equipment. Check the clearance in front of each fixture.')
        else if(fixed)summary(`Locked equipment blocks ${join(fixed)}. Unlock it to test other positions.`)
        else summary('This is the best layout found at this tolerance. Try a smaller allowance.')
      }else if(!enabled())summary('All equipment is locked. Unlock an item to try a different position.')
      else if(!blocked)summary(plan.k?`Move ${number(plan.k,'item')} to keep every route open under these settings.`:'The current layout already meets the selected placement allowance.')
      else if(plan.score===total && best.k>1){
        const single=budgets[1]
        const first=single?.k===1&&single.score>n?single.items.find((b,i)=>moved(b,room.items[i])):null
        summary(first?`Moving the ${first.label.toLowerCase()} alone gives access to ${single.score} of ${total} fixtures. Move ${number(best.k,'item')} to reach every fixture.`:
          `Move ${number(best.k,'item')} to reach every fixture.`)
      }
      else if(structural)summary((benefit+' '+join(structural)+' cannot be reached even without equipment.').trim())
      else if(fixed)summary((benefit+' Locked equipment blocks '+join(fixed)+'.').trim())
      else if(gained)summary(`${benefit} The robot can then reach ${plan.score} of ${total} fixtures.`)
      else summary('No improvement found. Try changing the tolerance or room dimensions.')
      set('apply',after||!room.items.length?icon('printer')+'View crew guide':icon('plan')+'Show parking zones')
    }
    if(after){
      set('actionLabel','Parking zones')
      if(trial)describeTrial()
    }else set('actionLabel',plan?(plan.k?'Suggested moves':'Equipment positions'):'Equipment')
  }
  function refresh(){stop();renderMap();describe()}
  function search(pick=false){
    const run=++rev
    after=false
    trial=null
    showPath=true
    result=plan=null
    now=planner.solve(room.items,true)
    const solver=placementSearch(room,planner,now)
    refresh()
    function advance(){
      if(run!==rev)return
      const start=performance.now()
      let tick
      do{
        tick=solver.next()
        if(tick.done){
          result=tick.value
          plan=result.best
          if(pick&&!playback){
            const gained=(plan?.mask||0)&~now.mask
            const options=gained||now.mask||planner.baseline.mask
            target=room.layout?Math.max(0,targets.findIndex((_,i)=>options&(1<<i))):
              gained&4?2:gained?targets.findIndex((_,i)=>gained&(1<<i)):2
          }
          if(playback)describe()
          else refresh()
          return
        }
      }while(performance.now()-start<14)
      set('apply',`Checking up to ${number(tick.value.k,'item')}…`)
      setTimeout(advance,0)
    }
    advance()
  }
  const editor=RoomEditor(load)
  function load(index){
    selected=-1
    room=editor.get(String(index))
    planner=roomPlanner(room)
    targets=planner.targets
    total=targets.length
    allMask=planner.allMask
    target=room.layout?0:2
    $('#target').replaceChildren(...targets.map((b,i)=>new Option(b.label,i)))
    if(room.layout)$('#example').title=room.name
    $('#margin').value=String(room.pad)
    $('#reserve').checked=room.reserve
    search(true)
  }
  function setView(next,run=false){
    if(next&&!plan)return
    const prev=where()
    selected=-1
    after=next
    trial=null
    showPath=!next
    if(next&&run){
      const gained=plan.mask&~now.mask
      if(gained&&!(gained&(1<<target)))target=targets.findIndex((_,i)=>gained&(1<<i))
    }
    refresh()
    animatePlacement(prev)
    if(next&&window.innerWidth<=840&&$('.studio').getBoundingClientRect().top<0)$('.studio').scrollIntoView({block:'start',behavior:reduced.matches?'instant':'smooth'})
  }
  function animatePlacement(prev){
    if(!reduced.matches)where().forEach((b,i)=>{
      const a=prev[i]
      if(moved(a,b))map.querySelector(`[data-piece="${i}"]`).animate([
        {transform:`translate(${a.x}px,${a.y}px)`},{transform:`translate(${b.x}px,${b.y}px)`}
      ],{duration:460,easing:'ease-in-out'})
    })
  }
  function inspect(t,animate=false){
    if(!t)return
    const prev=where()
    trial=t
    selected=t.i
    showPath=false
    if(t.lost)target=targets.findIndex((_,i)=>t.lost&(1<<i))
    refresh()
    if(animate)animatePlacement(prev)
  }
  function previewTrial(t){
    inspect(t,true)
    if(window.innerWidth<=840&&$('.studio').getBoundingClientRect().top<0)
      $('.studio').scrollIntoView({block:'start',behavior:reduced.matches?'instant':'smooth'})
  }

  // Elapsed time belongs to the last frame actually drawn. A paused route
  // never advances, even if the SVG is rebuilt to change the viewing angle.
  function stop(){
    if(playback)cancelAnimationFrame(playback.frame)
    playback=null
    $('#rewind').hidden=true
    set('play',icon('play')+'Play route')
  }
  function displayPose(){
    const {position}=playback
    const driver=$('#driver')
    driver.setAttribute('transform',`translate(${position.x} ${position.y})`)
    for(const layer of driver.querySelectorAll('[data-rotor]'))
      layer.setAttribute('transform',`rotate(${position.angle})`)
    const heading=$('#heading')
    if(heading){
      const angle=(Math.round(position.angle)%360+360)%360
      const label=` · ${playback.paused?'Paused':playback.motion} · ${angle}°`
      if(heading.textContent!==label)heading.textContent=label
    }
  }
  function routeControls(){
    const {paused,finished,dest}=playback
    $('#rewind').hidden=!paused
    if(finished){
      set('play',icon('play')+'Play route')
      updateHint(info.blocked?icon('circle-x')+`No open route to ${dest}.`:icon('circle-check')+dest+' reached. Select another fixture to see its route.')
    }else{
      set('play',paused?icon('play')+'Resume':icon('pause')+'Pause')
      updateHint(icon('route')+dest+'<span id="heading" aria-hidden="true"></span>')
    }
    displayPose()
  }
  function advanceRoute(time){
    const track=playback
    if(!track||track.paused||track.finished)return
    if(track.placing.some(a=>a.playState==='running')){
      track.frame=requestAnimationFrame(advanceRoute)
      return
    }
    if(!showPath){showPath=true;renderMap()}
    if(track.last!==null)track.elapsed+=time-track.last
    track.last=time
    const {moves,elapsed}=track
    while(track.index<moves.length&&moves[track.index].t<=elapsed)track.index++
    const a=moves[track.index-1],b=moves[track.index]
    if(!b){
      track.position=a
      track.finished=true
      routeControls()
      return
    }
    track.position=Planner.mix(a,b,(elapsed-a.t)/(b.t-a.t))
    const turn=Math.abs(Planner.delta(a.angle,b.angle))>.01
    track.motion=turn?(a.x===b.x&&a.y===b.y?'Turning':'Moving and turning'):
      a.x!==b.x&&a.y!==b.y?'Moving diagonally':'Moving'
    displayPose()
    track.frame=requestAnimationFrame(advanceRoute)
  }
  function play(){
    if(playback&&!playback.finished){
      playback.paused=!playback.paused
      playback.last=null
      if(playback.paused)cancelAnimationFrame(playback.frame)
      else playback.frame=requestAnimationFrame(advanceRoute)
      routeControls()
      return
    }
    if(info.travel.length<2)return
    // Translation and yaw use the same interpolation as the collision checks.
    const moves=[{...info.travel[0],t:0}]
    for(const end of info.travel.slice(1)){
      const a=moves.at(-1)
      const length=Math.hypot(end.x-a.x,end.y-a.y)
      const turn=Math.abs(Planner.delta(a.angle,end.angle))
      const duration=1000*Math.max(length/80,turn/110)
      if(duration>0)moves.push({...end,t:a.t+duration})
    }
    const placing=map.getAnimations({subtree:true})
    playback={moves,placing,index:1,position:moves[0],elapsed:0,last:null,
      paused:false,finished:false,dest:targets[target].label,
      motion:placing.length?'Positioning equipment':'Starting'}
    routeControls()
    playback.frame=requestAnimationFrame(advanceRoute)
  }

  function local(e){
    return new DOMPoint(e.clientX,e.clientY).matrixTransform($('#plane').getScreenCTM().inverse())
  }
  function put(i,x,y){
    const a=room.items[i]
    if(a.locked)return false
    const area=Planner.floor(room)
    const max=v=>room.layout?v:Math.floor(v/STEP)*STEP
    x=clamp(snap(x),0,max(area.w-a.w))
    y=clamp(snap(y),Math.ceil(area.top/STEP)*STEP,max(area.bottom-a.h))
    const current=where()[i]
    if(x===current.x&&y===current.y)return false
    if(after){
      const test=Planner.returnTest(room,planner,plan,parking().zones,i,{x,y})
      if(!test){updateHint('That spot is occupied. Try a different position.');return false}
      inspect(test)
      return true
    }
    const changed=room.items.map((b,j)=>i===j?{...b,x,y}:b)
    if(!validLayout(changed,0,room)){updateHint('That spot is occupied or blocks the entrance.');return false}
    room.items=changed
    return true
  }
  map.addEventListener('pointerdown',e=>{
    if(e.button!==0||drag)return
    const obj=e.target.closest('[data-piece]'),fixture=e.target.closest('[data-index]')
    if(obj){
      const i=+obj.dataset.piece
      const b=where()[i]
      if(b.locked){updateHint('Unlock the '+b.label.toLowerCase()+' in Current to move it.');return}
      e.preventDefault()
      const p=local(e)
      selected=i
      drag={id:e.pointerId,x:p.x-b.x,y:p.y-b.y,i,changed:false}
      map.setPointerCapture(e.pointerId)
      map.classList.add('grab')
      stop()
      renderMap()
    }else if(fixture){
      if(playback&&target===+fixture.dataset.index)return
      showPath=true
      target=+fixture.dataset.index
      stop()
      renderMap()
    }
  })
  map.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId)return
    const p=local(e)
    if(put(drag.i,p.x-drag.x,p.y-drag.y)){
      drag.changed=true
      if(after)return
      rev++
      result=plan=null
      now=planner.solve(room.items,true)
      refresh()
    }
  })
  map.addEventListener('lostpointercapture',e=>{
    if(drag?.id!==e.pointerId)return
    const {changed}=drag
    map.classList.remove('grab')
    drag=null
    if(changed&&!after)search()
    else renderMap()
  })
  map.addEventListener('keydown',e=>{
    const delta={ArrowUp:[0,-5],ArrowDown:[0,5],ArrowLeft:[-5,0],ArrowRight:[5,0]}[e.key]
    if(!delta||drag)return
    e.preventDefault()
    if(selected<0)selected=room.items.findIndex(b=>!b.locked)
    const b=where()[selected]
    if(b&&put(selected,b.x+delta[0],b.y+delta[1])&&!after)search()
  })
  $('#equipment').onclick=e=>{
    const btn=e.target.closest('button')
    if(!btn||drag)return
    if(btn.hasAttribute('data-lock')){
      const i=+btn.dataset.lock
      room.items[i].locked=!room.items[i].locked
      selected=-1
      search()
      $('#equipment').querySelector(`[data-lock="${i}"]`).focus({preventScroll:true})
    }else{
      const i=+btn.dataset.choose
      if(after)inspect(Planner.returnTest(room,planner,plan,parking().zones,i,where()[i]))
      else {stop();selected=i;renderMap()}
      map.focus()
      updateHint(room.items[selected].locked?'This item is locked.':'Use the arrow keys to move the selected item in 5 cm steps.')
    }
  }
  function guideContent(){
    if(!plan){set('paper','No placement plan is selected.');return}
    const rows=plan.items.map((b,i)=>{
      const a=parking().zones[i]
      const letter=b.letter??{cart:'A',bin:'B',recycle:'C'}[b.id]
      return `<tr><th>${letter} &nbsp; ${b.label}<small>${moveText(room.items[i],b)}</small></th>
        <td>${a.x} cm</td><td>${a.y} cm</td><td>${a.w} × ${a.h} cm</td></tr>`
    }).join('')
    const bounds=room.layout??{w:390,h:320}
    set('paper',`<h2>${rows?'Equipment parking plan':'Fixture access'}<span id="paper-name"></span></h2>
      ${rows?'<p>Keep each item inside its green box. Use the entrance on the drawing to orient the plan.</p>':''}
      <svg viewBox="${FloorPlan.frame(true,room.layout)}" role="img" aria-label="All equipment and return areas">${renderMap(true)}</svg>
      ${rows?`<p>Measure each box to its <b>upper left corner</b> from the left and top walls on this plan. Mark to the right and down.</p>
      <table><thead><tr><th>Item and move</th><th>From left</th><th>From top</th><th>Box W × D</th></tr></thead><tbody>${rows}</tbody></table>`:''}
      <p><b>${plan.score} of ${total} reachable</b> (started with ${count(now.mask)} of ${total}). ${priority()} ${plan.mask!==allMask?'Review '+join(allMask&~plan.mask)+'.':''}</p>
      <small>Simulated ${bounds.w} × ${bounds.h} cm room. Use the listed measurements, not the drawing scale. Check access for people, door swings, moving equipment, arm reach and actual robot routes on site before marking a floor.</small>`)
    if(room.name)$('#paper-name').textContent=' · '+room.name
  }
  function showGuide(){
    guideContent()
    $('#sheet').showModal()
    $('#sheet').scrollTop=0
  }
  $('#guide').onclick=showGuide
  $('#print').onclick=()=>window.print()
  window.addEventListener('beforeprint',guideContent)
  function edit(original){
    if(playback&&!playback.paused&&!playback.finished)play()
    editor.open(original)
  }
  $('#configure').onclick=()=>edit(room)
  $('#new-room').onclick=()=>edit(null)
  $('#example').onchange=e=>load(e.target.value)
  $('#restart').onclick=()=>load($('#example').value)
  $('#before').onclick=()=>setView(false)
  $('#after').onclick=()=>setView(true)
  $('#apply').onclick=()=>{
    if(trial){
      if(trial.inside)setView(true)
      else previewTrial(Planner.returnTest(room,planner,plan,parking().zones,trial.i,trial.dest))
    }else if(after||!room.items.length)showGuide()
    else setView(true,true)
  }
  $('#margin').onchange=e=>{room.pad=+e.target.value;search(true)}
  $('#reserve').onchange=e=>{room.reserve=e.target.checked;search(true)}
  $('#target').onchange=e=>{showPath=true;target=+e.target.value;stop();renderMap()}
  for(const id of ['model','plan'])$('#'+id).onclick=()=>{
    flat=id==='plan'
    pressed('model',!flat)
    pressed('plan',flat)
    renderMap()
  }
  $('#play').onclick=play
  $('#rewind').onclick=()=>{stop();renderMap();$('#play').focus({preventScroll:true})}
  load(editor.active)
}
