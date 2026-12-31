'use strict'

// A draft is independent of the live simulation until Save room.
function RoomEditor(load){
  const $=s=>document.querySelector(s)
  const dialog=$('#builder'),canvas=$('#draft'),menu=$('#example')
  const {clamp,intersects,doorway}=Planner
  const snap=x=>Math.round(x/5)*5
  const types={
    wc:['Toilet',44,66],sink:['Sink',90,50],wall:['Partition',10,110],
    cart:['Cart',60,40],bin:['Waste bin',36,36],recycle:['Recycling bin',30,30]
  }
  const library='equipment-planner.rooms.v1',last='equipment-planner.active'
  const saved=new Map(),undo=[],redo=[]
  let draft,layout,selected,drag,editKey,invalid,confirmDelete=false
  const all=()=>[...layout.blocks,...draft.items]
  const span=()=>layout.side%2?layout.h:layout.w
  const isFixture=b=>b.type==='wc'||b.type==='sink'
  const minSize=b=>isFixture(b)?35:b.type==='wall'?5:25
  const label=b=>b.label??b.name
  const selectedItem=()=>all()[selected]
  function nameItems(room){
    const count={}
    for(const [i,b] of room.items.entries()){
      count[b.id]=(count[b.id]||0)+1
      b.label=types[b.id][0]+(room.items.filter(a=>a.id===b.id).length>1?' '+count[b.id]:'')
      b.letter='ABC'[i]
    }
  }
  // Rebuild records from only the measurements and the supported object types.
  function read(record){
    const {name,layout:l,items,pad,reserve}=record
    const {w,h,side,opening,offset,blocks}=l
    const next={w,h,side,opening,offset,blocks:[]}
    if(typeof name!=='string'||!name.trim()||name.length>42||![0,5,10].includes(pad)||
      ![w,h].every(n=>Number.isInteger(n)&&n>=150&&n<=1000&&n%5===0)||
      ![0,1,2,3].includes(side)||![opening,offset].every(n=>Number.isInteger(n)&&n%5===0)||
      opening<60||offset<0||offset+opening>(side%2?h:w)||
      !Array.isArray(blocks)||blocks.length>44||!Array.isArray(items)||items.length>3)return
    const room={name,layout:next,items:[],pad,reserve:!!reserve}
    for(const b of blocks){
      if(!['wc','sink','wall'].includes(b.type)||![0,1,2,3].includes(b.side))return
      const {type,x,y,w,h,side}=b
      next.blocks.push({type,x,y,w,h,side})
    }
    for(const b of items){
      if(!['cart','bin','recycle'].includes(b.id))return
      const {id,x,y,w,h}=b
      room.items.push({id,x,y,w,h,locked:!!b.locked})
    }
    const fixtures=next.blocks.filter(isFixture)
    if(!fixtures.length||fixtures.length>12||next.blocks.length-fixtures.length>32)return
    const objects=next.blocks.concat(room.items)
    if(objects.some((b,i)=>![b.x,b.y,b.w,b.h].every(Number.isInteger)||b.w<minSize(b)||b.h<minSize(b)||
      b.x<0||b.y<0||b.x+b.w>w||b.y+b.h>h||intersects(b,doorway(next).access)||
      objects.slice(0,i).some(o=>intersects(b,o))))return
    nameItems(room)
    return room
  }
  const savedGroup=document.createElement('optgroup')
  savedGroup.label='My rooms'
  function updateMenu(key){
    savedGroup.replaceChildren()
    for(const [id,room] of saved)savedGroup.append(new Option(room.name,id))
    if(saved.size)menu.prepend(savedGroup)
    else savedGroup.remove()
    menu.value=key
    menu.title=menu.selectedOptions[0]?.textContent||''
  }
  function write(records){
    try{localStorage.setItem(library,JSON.stringify([...records]));return true}
    catch{message('Storage is unavailable. Allow browser storage to save rooms.',true);return false}
  }
  let active='1'
  try{
    for(const [id,record] of JSON.parse(localStorage.getItem(library)||'[]')){
      if(typeof id!=='string'||!/^room-[a-z0-9-]+$/.test(id))continue
      const room=read(record)
      if(room)saved.set(id,room)
    }
    const previous=localStorage.getItem(last)
    if(saved.has(previous))active=previous
  }catch{}
  updateMenu(active)
  function get(key){
    menu.title=menu.selectedOptions[0]?.textContent||''
    try{localStorage.setItem(last,key)}catch{}
    if(saved.has(key))return structuredClone(saved.get(key))
    return Planner.scenario(+key)
  }
  function message(text,error=false){
    $('#builder-message').textContent=text
    $('#builder-message').classList.toggle('problem',error)
  }
  function resetDelete(){
    confirmDelete=false
    $('#delete-room').classList.remove('confirm')
    $('#delete-room').setAttribute('aria-label','Delete saved room')
  }
  function state(){return {room:structuredClone(draft),selected}}
  function remember(before){
    if(undo.length===80)undo.shift()
    undo.push(before)
    redo.length=0
    resetDelete()
  }
  function restore(from,to){
    if(!from.length||drag)return
    to.push(state())
    const old=from.pop()
    draft=old.room
    layout=draft.layout
    selected=old.selected
    resetDelete()
    render()
  }
  function change(fn){
    const before=state()
    fn()
    if(JSON.stringify(before.room)!==JSON.stringify(draft))remember(before)
    render()
  }
  function open(original){
    editKey=original&&saved.has(menu.value)?menu.value:null
    draft=original?Planner.asDesign(original):{
      layout:{w:400,h:320,side:0,offset:40,opening:100,blocks:[]},items:[],reserve:true,pad:5
    }
    layout=draft.layout
    undo.length=redo.length=0
    selected=-1
    drag=null
    let name=draft.name||(!original?'My room':menu.selectedOptions[0].textContent+' copy')
    const exists=n=>Array.from(saved.values()).some(r=>r.name===n)
    if(!editKey&&exists(name)){
      let i=2
      while(exists(name+' '+i))i++
      name+=' '+i
    }
    $('#room-name').value=name
    $('#builder-title').textContent=original?'Edit room':'New room'
    $('#save-room').textContent=editKey?'Save changes':'Save room'
    $('#delete-room').hidden=!editKey
    resetDelete()
    render()
    dialog.showModal()
    $('.build-content').scrollTop=0
    $('#properties').scrollTop=0
    if(window.matchMedia('(pointer: coarse)').matches)$('#room-name').blur()
    else{$('#room-name').focus({preventScroll:true});$('#room-name').select()}
  }
  function save(){
    for(const input of dialog.querySelectorAll('input[type=number]')){
      if(!input.closest('[hidden]')&&!input.reportValidity())return
    }
    const name=$('#room-name').value.trim()
    if(!name){message('Give this room a name.',true);$('#room-name').focus();return}
    if([...saved].some(([id,r])=>id!==editKey&&r.name.toLowerCase()===name.toLowerCase())){
      message('That room name is already in use.',true);$('#room-name').focus();return
    }
    if(invalid){message(invalid,true);return}
    const room=read({...draft,name})
    if(!room){message('Check the room and object measurements.',true);return}
    const id=editKey||'room-'+crypto.randomUUID()
    if(!write(new Map(saved).set(id,room)))return
    saved.set(id,room)
    updateMenu(id)
    dialog.close()
    load(id)
  }
  function removeRoom(){
    if(!editKey)return
    if(!confirmDelete){
      confirmDelete=true
      $('#delete-room').classList.add('confirm')
      $('#delete-room').setAttribute('aria-label','Confirm deletion')
      message('Press delete again to remove this saved room.',true)
      return
    }
    const next=new Map(saved)
    next.delete(editKey)
    if(!write(next))return
    saved.delete(editKey)
    updateMenu('1')
    dialog.close()
    load('1')
  }

  function palette(){
    $('#palette').innerHTML=Object.entries(types).map(([id,[name,w,h]])=>{
      const art=id==='wall'?'<rect x="0" width="12" height="100" fill="#607084" rx="3"/>':
        ['wc','sink'].includes(id)?FloorPlan.part({id:'tool',type:id,x:0,y:0,w,h,side:id==='wc'?0:2},true):
        FloorPlan.piece({id,w,h,letter:''},true)
      return `<button data-add="${id}" aria-label="Add ${name.toLowerCase()}" title="Add ${name.toLowerCase()}">
        <svg viewBox="-3 -3 ${w+6} ${h+6}" aria-hidden="true">${art}</svg>${id==='recycle'?'Recycling':name}</button>`
    }).join('')
  }
  function add(id){
    const [name,w,h]=types[id]
    const object=['wc','sink','wall'].includes(id)?{type:id,side:id==='sink'?2:0,w,h}:{id,w,h,locked:false}
    const blocks=all(),access=doorway(layout).access,area=Planner.floor(draft)
    const pad=object.type?0:draft.pad
    const x0=id==='wc'?layout.w*.22:id==='sink'?layout.w*.7:layout.w/2
    const y0=id==='wc'?0:id==='sink'?layout.h-h:(layout.h-h)/2
    let pos,best=Infinity
    for(let y=0;y+h<=layout.h;y+=5)for(let x=0;x+w<=layout.w;x+=5){
      const dist=Math.abs(x+w/2-x0)+Math.abs(y-y0)*(isFixture(object)?10:1)
      if(dist>=best)continue
      const b={x,y,w,h}
      if(intersects(b,access)||blocks.some(o=>intersects(o,b)))continue
      const wide=Planner.expand(b,pad)
      const spacing=isFixture(object)&&blocks.some(o=>isFixture(o)&&intersects(Planner.expand(b,28),o))?120:0
      const cost=dist+spacing+(pad&&(!Planner.onFloor(wide,area)||draft.items.some(o=>intersects(Planner.expand(o,pad),wide)))?3000:0)
      if(cost<best){pos={x,y};best=cost}
    }
    if(!pos){message('No space for this '+name.toLowerCase()+'. Move another object or enlarge the room.',true);return}
    change(()=>{
      const list=object.type?layout.blocks:draft.items
      list.push(Object.assign(object,pos))
      selected=all().indexOf(object)
    })
    canvas.focus({preventScroll:true})
  }
  function check(){
    const objects=all(),errors=new Set(),access=doorway(layout).access
    let error=''
    for(const [i,b] of objects.entries()){
      if(b.x<0||b.y<0||b.x+b.w>layout.w||b.y+b.h>layout.h){
        error||=label(b)+' extends outside the room.'
        errors.add(i)
      }
      if(intersects(b,access)){
        error||=label(b)+' blocks the entrance. Move it out of the blue area.'
        errors.add(i)
      }
      for(let j=0;j<i;j++)if(intersects(b,objects[j])){
        error||=label(b)+' overlaps '+label(objects[j])+'. Move one of them.'
        errors.add(i);errors.add(j)
      }
    }
    if(!objects.some(isFixture))error||='Add a toilet or sink to give the robot a destination.'
    invalid=error
    const hint=draft.items.length===3&&selectedItem()?.id?'All 3 equipment slots are in use.':'Rooms are saved in this browser.'
    message(invalid||hint,!!invalid&&!!objects.length)
    return errors
  }
  function draw(){
    const {w,h,side,opening}=layout
    const door=doorway(layout),access=door.access
    const errors=check()
    const box=(b,style)=>`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" ${style}/>`
    const size=Math.max(1,Math.max(w,h)/530)
    const selectedBox=selectedItem()
    const border=36*size
    canvas.setAttribute('viewBox',[-border,-border,w+2*border,h+2*border].join(' '))
    const geometry=Planner.structure(layout)
    const arrow=door.at(22)
    const dim=(x,y,text,angle=0)=>`<text transform="translate(${x} ${y}) rotate(${angle})" fill="#516174" text-anchor="middle" font-size="${size*10}" font-weight="560">${text}</text>`
    const markup=`<defs>
      <pattern id="fine-grid" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 5V0H5" stroke="#eef1f5" stroke-width=".6" fill="none"/></pattern>
      <pattern id="major-grid" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M0 25V0H25" stroke="#cdd7e3" stroke-width=".75" fill="none"/></pattern>
    </defs>
    ${dim(w/2,side===2?h+24*size:-15*size,w+' cm')}
    ${dim(side===1?w+23*size:-15*size,h/2,h+' cm',-90)}
    ${['white','url(#fine-grid)','url(#major-grid)'].map(fill=>box({x:0,y:0,w,h},`fill="${fill}"`)).join('')}
    ${geometry.parts.filter(b=>b.type==='outer').map(b=>box(b,'fill="#425062"')).join('')}
    <g data-door="true">
      ${box(access,'fill="#edf3ff" stroke="#8aa8ee" stroke-dasharray="3 3"')}
      <g transform="translate(${arrow.x} ${arrow.y}) rotate(${side*90})">
        <path d="M0 11v-21m-7 7 7-7 7 7" stroke="#244fe7" stroke-width="2.1" fill="none" stroke-linecap="round"/>
      </g>
      <path transform="translate(${door.x} ${door.y}) rotate(${side*90})" d="M${-opening/2} 0h${opening}" stroke="#2852ed" stroke-width="4" stroke-dasharray="5 3"/>
      ${dim(door.x-door.dx*18*size,door.y-door.dy*18*size+3*size,'Entrance',side%2?-90:0)}
    </g>
    ${!all().length?dim(w/2,h*.46,'Add a toilet or sink to start') : ''}
    ${all().map((b,i)=>{
      const bad=errors.has(i),active=selected===i
      const color=bad?'#d94525':active?'#244fe7':'#64748a'
      const inset=Planner.expand(b,2.5)
      const front=isFixture(b)?`<path transform="translate(${b.x+b.w/2} ${b.y+b.h/2}) rotate(${b.side*90}) translate(0 ${(b.side%2?b.w:b.h)/2+6})" d="M-5 3 0-2 5 3" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/>`:''
      return `<g data-object="${i}" aria-label="${label(b)}"><title>${label(b)}</title>
        ${b.type?FloorPlan.part({...b,id:'draft-'+i},true):`<g transform="translate(${b.x} ${b.y})">${FloorPlan.piece(b,true)}</g>`}
        ${front}
        ${box(inset,`rx="2" fill="${bad?'#ff5b3725':'transparent'}" stroke="${bad||active?color:'transparent'}" stroke-width="${1.6*size}"`)}
      </g>`
    }).join('')}
    ${selectedBox?`<g data-size="true" transform="translate(${selectedBox.x+selectedBox.w} ${selectedBox.y+selectedBox.h})">
      <circle r="${11*size}" fill="transparent"/><rect x="${-4*size}" y="${-4*size}" width="${8*size}" height="${8*size}" rx="1.5" fill="#2450e7" stroke="white" stroke-width="1.3"/></g>`:''}`
    canvas.innerHTML=markup
  }

  function render(){
    const {w,h,side,opening,offset}=layout
    const counts={wc:0,sink:0,wall:0}
    for(const b of layout.blocks)b.name=types[b.type][0]+' '+(++counts[b.type])
    nameItems(draft)
    const current=selectedItem()
    $('#undo').disabled=!undo.length
    $('#redo').disabled=!redo.length
    for(const btn of $('#palette').children){
      const id=btn.dataset.add
      const limit=id==='wall'?counts.wall>=32:['wc','sink'].includes(id)?counts.wc+counts.sink>=12:draft.items.length>=3
      btn.disabled=limit
      btn.title=limit?id==='wall'?'Up to 32 partitions':['wc','sink'].includes(id)?'Up to 12 fixtures':'Up to 3 pieces of equipment':btn.getAttribute('aria-label')
    }
    $('#room-width').value=w
    $('#room-depth').value=h
    $('#door-wall').value=side
    $('#door-width').value=opening
    $('#door-width').max=span()
    $('#door-offset').value=offset
    $('#door-offset').max=span()-opening
    $('#offset-label').textContent=side%2?'From top':'From left'
    const list=$('#objects')
    list.replaceChildren(new Option('Select item','-1'))
    all().forEach((b,i)=>list.add(new Option(label(b),i)))
    list.value=String(selected)
    list.disabled=!all().length
    $('#empty-selection').hidden=!!current
    $('#item-details').hidden=!current
    if(current){
      for(const k of ['x','y','w','h']){
        const el=$('#obj-'+k)
        el.min=k==='x'||k==='y'?0:minSize(current)
        el.max=k==='x'||k==='w'?w:h
        el.value=current[k]
      }
      $('#approach').hidden=!isFixture(current)
      $('#fix-item').hidden=!!current.type
      $('#obj-side').value=current.side??0
      $('#obj-locked').checked=!!current.locked
    }
    $('#draft-help').textContent=current?
      label(current)+' · '+current.w+' × '+current.h+' cm':
      'Drag objects or the entrance to move them.'
    draw()
  }
  function fitDoor(){
    layout.opening=Math.min(layout.opening,span())
    layout.offset=clamp(layout.offset,0,span()-layout.opening)
  }
  function constrain(b){
    b.x=clamp(b.x,0,Math.max(0,layout.w-b.w))
    b.y=clamp(b.y,0,Math.max(0,layout.h-b.h))
  }
  function rotate(b,side){
    if((side-(b.side??0))%2){
      const x=b.x,y=b.y,w=b.w
      b.w=b.h;b.h=w
      b.x=snap(x+(w-b.w)/2)
      b.y=snap(y+(b.w-w)/2)
      if(x===0)b.x=0
      if(y===0)b.y=0
      if(x+w===layout.w)b.x=layout.w-b.w
      if(y+b.w===layout.h)b.y=layout.h-b.h
      constrain(b)
    }
    if(isFixture(b))b.side=side
  }
  function remove(){
    if(!selectedItem())return
    change(()=>{
      if(selected<layout.blocks.length)layout.blocks.splice(selected,1)
      else draft.items.splice(selected-layout.blocks.length,1)
      selected=-1
    })
  }
  const position=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(canvas.getScreenCTM().inverse())
  canvas.onpointerdown=e=>{
    if(e.button!==0||drag)return
    const handle=e.target.closest('[data-size]'),door=e.target.closest('[data-door]'),obj=e.target.closest('[data-object]')
    e.preventDefault()
    canvas.focus({preventScroll:true})
    if(!handle)selected=obj?Number(obj.dataset.object):-1
    if(door||obj||handle){
      drag={id:e.pointerId,door:!!door,resize:!!handle,start:position(e),before:state(),original:{...selectedItem()},offset:layout.offset}
      canvas.setPointerCapture(e.pointerId)
    }
    render()
  }
  canvas.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return
    const p=position(e),dx=p.x-drag.start.x,dy=p.y-drag.start.y
    const b=selectedItem(),a=drag.original
    if(drag.door){
      layout.offset=snap(drag.offset+(layout.side%2?dy:dx))
      fitDoor()
    }else if(drag.resize){
      b.w=clamp(a.w+snap(dx),minSize(b),Math.max(minSize(b),layout.w-b.x))
      b.h=clamp(a.h+snap(dy),minSize(b),Math.max(minSize(b),layout.h-b.y))
    }else{
      b.x=a.x+snap(dx);b.y=a.y+snap(dy);constrain(b)
    }
    render()
  }
  canvas.onlostpointercapture=e=>{
    if(drag?.id!==e.pointerId)return
    if(JSON.stringify(draft)!==JSON.stringify(drag.before.room))remember(drag.before)
    drag=null
    render()
  }
  canvas.onkeydown=e=>{
    if(drag||!selectedItem())return
    if(['Backspace','Delete'].includes(e.key)){e.preventDefault();remove();return}
    const move={ArrowUp:[0,-5],ArrowDown:[0,5],ArrowLeft:[-5,0],ArrowRight:[5,0]}[e.key]
    if(!move)return
    e.preventDefault()
    change(()=>{
      const b=selectedItem()
      b.x+=move[0];b.y+=move[1];constrain(b)
    })
  }
  dialog.onkeydown=e=>{
    if(e.target.tagName==='INPUT'){
      if(e.key==='Enter'){e.preventDefault();e.target.blur()}
      return
    }
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){
      e.preventDefault()
      if(e.shiftKey)restore(redo,undo)
      else restore(undo,redo)
    }
  }
  for(const [id,key] of Object.entries({'room-width':'w','room-depth':'h','door-offset':'offset','door-width':'opening'})){
    const field=$('#'+id)
    field.onchange=()=>{
      if(!field.checkValidity()){
        const msg=field.labels[0].textContent+' must be '+field.min+'–'+field.max+' cm in steps of 5.'
        message(msg,true);return
      }
      change(()=>{layout[key]=field.valueAsNumber;fitDoor()})
    }
  }
  for(const key of ['x','y','w','h']){
    const field=$('#obj-'+key)
    field.onchange=()=>{
      if(!field.checkValidity()){
        const msg='Use whole centimeters from '+field.min+' to '+field.max+'.'
        message(msg,true);return
      }
      change(()=>{selectedItem()[key]=field.valueAsNumber})
    }
  }
  $('#door-wall').onchange=e=>change(()=>{layout.side=+e.target.value;fitDoor()})
  $('#objects').onchange=e=>{selected=+e.target.value;render()}
  $('#obj-side').onchange=e=>change(()=>rotate(selectedItem(),+e.target.value))
  $('#obj-locked').onchange=e=>change(()=>{selectedItem().locked=e.target.checked})
  $('#rotate').onclick=()=>change(()=>rotate(selectedItem(),((selectedItem().side??0)+1)%4))
  $('#remove').onclick=remove
  $('#undo').onclick=()=>restore(undo,redo)
  $('#redo').onclick=()=>restore(redo,undo)
  $('#save-room').onclick=save
  $('#delete-room').onclick=removeRoom
  $('#cancel-room').onclick=()=>dialog.close()
  palette()
  $('#palette').onclick=e=>{
    const button=e.target.closest('[data-add]')
    if(button&&!button.disabled&&!drag)add(button.dataset.add)
  }
  return {open,get,active}
}
