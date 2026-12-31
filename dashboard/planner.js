'use strict'

const Planner = (() => {
  // Coordinates in cm. x points right and y points down on the floor plan.
  // The only rotated object is the robot. Every solid in the room is a rectangle.
  const BODY = Object.freeze({ width:46, length:75 })
  const ROOM = Object.freeze({ w:390, h:320 })
  const FIXTURES = [
    ...[65,195,325].map((x,i)=>({code:'T'+(i+1), label:'Toilet '+(i+1), x, edge:66, dir:1})),
    ...[190,304].map((x,i)=>({code:'S'+(i+1), label:'Sink '+(i+1), x, edge:270, dir:-1}))
  ]
  const clamp = (n,a,b)=>Math.min(b,Math.max(a,n))

  function rect(id,name,x,y,w,h,type='wall') {
    return {id,name,x,y,w,h,type}
  }
  function solids(gaps) {
    const parts = [
      rect('north','back wall',-6,-6,402,6), rect('west','left wall',-6,0,6,326),
      rect('east','right wall',390,0,6,326), rect('southL','entrance wall',0,320,20,6),
      rect('southR','front wall',120,320,270,6),
      rect('divider1','stall divider',127,0,6,147),rect('divider2','stall divider',257,0,6,147)
    ]
    FIXTURES.forEach(({x,code,label,dir},i)=>{
      const toilet=dir===1
      parts.push(rect(code,label,x-(toilet?22:46),toilet?0:270,toilet?44:92,toilet?66:50,toilet?'wc':'sink'))
      if(toilet) {
        const center=x, gap=gaps[i]
        const left=i===0?0:x-62, right=i===2?390:x+62
        parts.push(rect(code+'L','left divider',left,139,center-gap/2-left,8,'jamb'))
        parts.push(rect(code+'R','right divider',center+gap/2,139,right-center-gap/2,8,'jamb'))
      }
    })
    return parts
  }

  // Compute routes with the current set of equipment obstacles.
  const STEP=5
  const ALL=(1<<FIXTURES.length)-1
  const count=mask=>{let n=0;while(mask){n++;mask&=mask-1}return n}
  const fixtures=mask=>FIXTURES.filter((_,i)=>mask&(1<<i))

  function expand(box,pad){
    return {x:box.x-pad,y:box.y-pad,w:box.w+pad*2,h:box.h+pad*2}
  }
  // Side indices follow the robot's heading as it enters or approaches a fixture.
  // 0 = from below, 1 = from the left, 2 = from above, 3 = from the right.
  function doorway(layout){
    const {w,h,side,offset,opening}=layout
    const horizontal=side%2===0
    const center=Math.round((offset+opening/2)/STEP)*STEP
    const x=horizontal?center:side===1?0:w,y=horizontal?side===0?h:0:center
    const [dx,dy]=[[0,-1],[1,0],[0,1],[-1,0]][side]
    const at=d=>pose(x+dx*d,y+dy*d,side*90)
    const strip=(width,depth,start=0)=>({
      x:x+(horizontal?-width/2:dx>0?start:-depth-start),
      y:y+(!horizontal?-width/2:dy>0?start:-depth-start),
      w:horizontal?width:depth,h:horizontal?depth:width
    })
    return {x,y,dx,dy,at,strip,entry:at(40),first:at(45),access:strip(56,86)}
  }
  function asDesign(room){
    if(room.layout)return structuredClone(room)
    const blocks=solids(room.gaps).filter(b=>['wc','sink','jamb'].includes(b.type)||b.id.startsWith('divider'))
      .map(({x,y,w,h,type})=>({x,y,w,h,type:type==='jamb'?'wall':type,side:type==='sink'?2:0}))
    return {layout:{...ROOM,side:0,offset:20,opening:100,blocks},items:structuredClone(room.items),pad:room.pad,reserve:room.reserve}
  }
  function structure(layout){
    const {w,h,side,offset,opening,blocks}=layout
    const door=doorway(layout),parts=[],targets=[]
    for(let i=0;i<4;i++){
      const span=i%2?h:w
      const pieces=i===side?[[0,offset],[offset+opening,span]]:[[0,span]]
      for(const [a,b] of pieces){
        if(a===b)continue
        const x=i%2?i===1?-6:w:a,y=i%2?a:i===0?h:-6
        parts.push(rect('outer'+parts.length,'wall',x,y,i%2?6:b-a,i%2?b-a:6,'outer'))
      }
    }
    // Keep the robot inside after it crosses the opening. Its padded tail
    // extends 0.5 cm past the boundary in the initial pose.
    parts.push({...door.strip(opening+10,6,-7),type:'threshold'})
    const counts={wc:0,sink:0,wall:0}
    for(const b of blocks){
      const n=++counts[b.type]
      const wc=b.type==='wc',wall=b.type==='wall'
      const id=(wall?'W':wc?'T':'S')+n
      const name=(wall?'Partition':wc?'Toilet':'Sink')+' '+n
      const part={...b,id,name}
      parts.push(part)
      if(!wall)targets.push({...part,code:id,label:name})
    }
    return {w,h,door,targets,parts}
  }
  function floor(room){
    if(!room?.layout)return {w:ROOM.w,top:147,bottom:270,avoid:[]}
    const {w,h,blocks}=room.layout
    return {w,top:0,bottom:h,avoid:[...blocks,doorway(room.layout).access]}
  }
  function onFloor(box,area=floor()){
    return box.x>=0 && box.x+box.w<=area.w && box.y>=area.top && box.y+box.h<=area.bottom &&
      !area.avoid.some(b=>intersects(box,b))
  }
  function stopsAt(f,i,y,angle,stops){
    if(angle!==f.side*90)return
    if(f.side%2===0){
      const gap=(f.side===0?y-f.y-f.h:f.y-y)-BODY.length/2
      const x=f.x+f.w/2,reach=Math.min(20,f.w/2-3)
      if(gap>=12&&gap<=32)stops.push({i,x,lo:Math.ceil((x-reach)/STEP),hi:Math.floor((x+reach)/STEP)})
    }else if(Math.abs(y-f.y-f.h/2)<=Math.min(20,f.h/2-3)){
      const edge=f.side===1?f.x:f.x+f.w,dir=f.side===1?-1:1
      const x=edge+dir*(BODY.length/2+22)
      stops.push({i,x,lo:Math.ceil((x-10)/STEP),hi:Math.floor((x+10)/STEP)})
    }
  }

  // Poses use degrees clockwise from the top of the plan. Include clearance in the
  // moving rectangle, separately from the crew's equipment tolerance.
  const BUFFER=3, A=BODY.width/2+BUFFER, B=BODY.length/2+BUFFER
  const RAD=Math.PI/180, R=Math.hypot(A,B), EPS=1e-7
  const delta=(a,b)=>((b-a)%360+540)%360-180
  const pose=(x,y,angle)=>({x,y,angle})
  const defaultEntry=pose(70,280,0)
  const mix=(a,b,t)=>pose(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.angle+delta(a.angle,b.angle)*t)

  function axes(angle){
    const c=Math.cos(angle*RAD),s=Math.sin(angle*RAD)
    return {c,s,u:A*Math.abs(c)+B*Math.abs(s),v:A*Math.abs(s)+B*Math.abs(c)}
  }
  function free(x,y,angle,b){
    const {c,s,u,v}=axes(angle),w=b.w/2,h=b.h/2
    const dx=x-b.x-w,dy=y-b.y-h
    return Math.abs(dx)>u+w+EPS || Math.abs(dy)>v+h+EPS ||
      Math.abs(c*dx+s*dy)>A+w*Math.abs(c)+h*Math.abs(s)+EPS ||
      Math.abs(c*dy-s*dx)>B+h*Math.abs(c)+w*Math.abs(s)+EPS
  }

  // On any fixed axis, the projection of each moving corner deviates
  // from the chord joining its endpoints by at most R * yaw^2 / 8.
  // Expand both ends by that amount, then look for a separating axis.
  // Subdivide ambiguous turns. Even grazing, unresolved contact is blocked.
  function swept(a,b,o,p=axes(a.angle),q=axes(b.angle),depth=0){
    const halfW=o.w*.5,halfH=o.h*.5
    const x=a.x-o.x-halfW,y=a.y-o.y-halfH
    const dx=b.x-a.x,dy=b.y-a.y
    const yaw=delta(a.angle,b.angle)*RAD
    const pad=EPS+R*yaw*yaw/8
    if(Math.min(x-p.u,x+dx-q.u)>halfW+pad || Math.max(x+p.u,x+dx+q.u)<-halfW-pad ||
       Math.min(y-p.v,y+dy-q.v)>halfH+pad || Math.max(y+p.v,y+dy+q.v)<-halfH-pad)return true
    function separated(i,j){
      const r=halfW*Math.abs(i)+halfH*Math.abs(j)+pad
      const h0=r+A*Math.abs(i*p.c+j*p.s)+B*Math.abs(j*p.c-i*p.s)
      const h1=r+A*Math.abs(i*q.c+j*q.s)+B*Math.abs(j*q.c-i*q.s)
      const d0=x*i+y*j,d1=d0+dx*i+dy*j
      return (d0>h0&&d1>h1)||(d0< -h0&&d1< -h1)
    }
    if(separated(p.c,p.s)||separated(-p.s,p.c))return true
    if(!yaw){
      // The swept polygon also has two edges parallel to the displacement.
      const len=Math.hypot(dx,dy)
      return len>0&&separated(-dy/len,dx/len)
    }
    if(separated(q.c,q.s)||separated(-q.s,q.c))return true
    if(depth>=10)return false
    const mid=mix(a,b,.5),m=axes(mid.angle)
    if(!free(mid.x,mid.y,mid.angle,o))return false
    return swept(a,mid,o,p,m,depth+1)&&swept(mid,b,o,m,q,depth+1)
  }
  function clear(a,b,boxes){
    const p=axes(a.angle),q=axes(b.angle)
    for(const obstacle of boxes)if(!swept(a,b,obstacle,p,q))return false
    return true
  }

  // At fixed y and yaw, intersect the four separating-axis inequalities
  // to find the whole interval of center x values blocked by a rectangle.
  function cut(y,r,b){
    const {c,s,u,v}=r,w=b.w/2,h=b.h/2,dy=y-b.y-h
    if(Math.abs(dy)>v+h+EPS)return null
    let lo=-u-w,hi=u+w
    if(Math.abs(c*s)>1e-10){
      const k=(A+w*Math.abs(c)+h*Math.abs(s))/Math.abs(c),a=-s*dy/c
      const l=(B+h*Math.abs(c)+w*Math.abs(s))/Math.abs(s),d=c*dy/s
      lo=Math.max(lo,a-k,d-l)
      hi=Math.min(hi,a+k,d+l)
    }
    return [Math.ceil((b.x+w+lo-EPS)/STEP),Math.floor((b.x+w+hi+EPS)/STEP)]
  }

  // Each run collapses a clear horizontal strip to one graph vertex.
  // This keeps thousands of placement comparisons practical. The yaw samples
  // seed the search. Final paths can use continuous positions and headings.
  const YAW=15, DIRS=360/YAW
  const reach=Math.ceil((R+STEP)/STEP)*STEP
  // All four values are nonnegative integer centimeters below 2048.
  const boxKey=b=>((b.w*2048+b.h)*2048+b.y)*2048+b.x
  const rot=Array.from({length:DIRS},(_,i)=>axes(i*YAW))
  function makePlanner(gaps,layout){
    const geometry=layout?structure(layout):null
    const parts=geometry?.parts??solids(gaps)
    const targets=geometry?.targets??FIXTURES
    const entry=geometry?.door.entry??defaultEntry
    const startPose=geometry?.door.first??pose(entry.x,entry.y-STEP,0)
    const ROWS=layout?layout.h/STEP+1:entry.y/STEP,COLS=(layout?.w??ROOM.w)/STEP+1,SIZE=ROWS*DIRS
    const allMask=(1<<targets.length)-1
    // A clear stopping pose on the other side of a thin wall is not access.
    function approach(f,x,y){
      const offset=BODY.length/2
      if(f.side%2===0){
        const end=f.side===0?f.y+f.h:f.y,tip=y+(f.side===0?-offset:offset)
        return {x:x-3,y:Math.min(end,tip),w:6,h:Math.abs(tip-end)}
      }
      const end=f.side===1?f.x:f.x+f.w,tip=x+(f.side===1?offset:-offset)
      return {x:Math.min(end,tip),y:y-3,w:Math.abs(tip-end),h:6}
    }
    const rows=Array.from({length:SIZE},(_,id)=>{
      const d=Math.floor(id/ROWS),y=id%ROWS*STEP,r=rot[d]
      const spans=[]
      const near=parts.filter(b=>y+R+STEP>=b.y&&y-R-STEP<=b.y+b.h)
      const cuts=near.map(b=>cut(y,r,b)).filter(Boolean).sort((a,b)=>a[0]-b[0])
      let from=0
      for(const [lo,hi] of cuts){
        if(lo>from)spans.push(from,lo-1)
        from=Math.max(from,hi+1)
      }
      if(from<COLS)spans.push(from,COLS-1)
      const stops=[]
      if(layout){if(d%6===0)targets.forEach((f,i)=>stopsAt(f,i,y,d*YAW,stops))}
      else if(d===0||d===DIRS/2)FIXTURES.forEach((f,i)=>{
        const gap=(y-f.edge)*f.dir-BODY.length/2
        if(d===(f.dir===1?0:DIRS/2)&&gap>=12&&gap<=32)
          stops.push({i,x:f.x,lo:Math.ceil((f.x-20)/STEP),hi:Math.floor((f.x+20)/STEP)})
      })
      return {id,y,d,angle:d*YAW,r,near,spans,stops,links:[]}
    })
    const edgesPerRow=8*3, offsets=[0,-1,1]
    const staticEdges=new Uint8Array(SIZE/2*edgesPerRow*COLS)
    for(const row of rows){
      if(!row.spans.length)continue
      for(const turn of [0,1,-1])for(const step of [0,-1,1]){
        if(!(turn||step)||row.y+step*STEP<0||row.y+step*STEP>=ROWS*STEP)continue
        const id=((row.d+turn+DIRS)%DIRS)*ROWS+row.y/STEP+step
        if(rows[id].spans.length){
          // Key the 8 neighboring (y, angle) pairs and 3 lateral offsets.
          const code=(turn+1)*3+step+1
          const edge=((row.d%(DIRS/2))*edgesPerRow+(code>4?code-1:code)*3)
          row.links.push({next:rows[id],edge})
        }
      }
    }

    // Cache one set of per-row exclusions per piece and position. A rectangle
    // has the same footprint after a half-turn.
    let baseline
    const cache=new Map(),shapes=new Map()
    // Edge clearance only depends on the size and the relative location
    // of one obstacle. Nearby placements reuse the same swept tests.
    function obstaclesFor(b){
      const key=b.w*2048+b.h
      let table=shapes.get(key)
      const cols=Math.ceil((b.w+reach*2)/STEP)+1
      const height=Math.ceil((b.h+reach*2)/STEP)+1
      if(!table){
        if(shapes.size>=12)shapes.clear()
        table=new Uint8Array(DIRS/2*edgesPerRow*height*cols)
        shapes.set(key,table)
      }
      return {b,table,cols,stride:cols*height}
    }
    function bridgeClear(row,next,edge,x,z,bands){
      const key=(edge*ROWS+row.y/STEP)*COLS+x
      if(!staticEdges[key]){
        const a=pose(x*STEP,row.y,row.angle),b=pose(z*STEP,next.y,next.angle)
        staticEdges[key]=clear(a,b,row.near)?1:2
      }
      if(staticEdges[key]===2)return false
      for(let i=0;i<bands.length;i++){
        const {b,table,cols,stride}=bands[i]
        const dx=x*STEP-b.x,dy=row.y-b.y
        if(dx< -reach||dx>b.w+reach||dy< -reach||dy>b.h+reach)continue
        if(dx%STEP||dy%STEP){
          if(!swept(pose(x*STEP,row.y,row.angle),pose(z*STEP,next.y,next.angle),b,row.r,next.r))return false
          continue
        }
        const k=edge*stride+((dy+reach)/STEP)*cols+(dx+reach)/STEP
        if(!table[k]){
          const ok=swept(pose(x*STEP,row.y,row.angle),pose(z*STEP,next.y,next.angle),b,row.r,next.r)
          table[k]=ok?1:2
        }
        if(table[k]===2)return false
      }
      return true
    }
    function exclusions(b){
      const key=boxKey(b)
      let band=cache.get(key)
      if(band)return band
      band=new Int16Array(SIZE)
      for(let i=0;i<SIZE/2;i++){
        const row=rows[i]
        if(!row.spans.length)continue
        const range=cut(row.y,row.r,b)
        if(range){
          band[2*i]=range[0]
          band[2*i+1]=range[1]+1
        }
      }
      if(cache.size>=Math.min(6000,Math.floor(12000000/SIZE)))cache.clear()
      // A shortened empty-room path is also a legitimate continuous
      // candidate even if the seed grid misses that route around a box.
      let pass=0
      baseline.paths.forEach((path,j)=>{
        if(!path.length||!path.every((p,i)=>!i||swept(path[i-1],p,b)))return
        const stop=path.at(-1)
        if(!layout||!intersects(approach(targets[j],stop.x,stop.y),b))pass|=1<<j
      })
      band={...obstaclesFor(b),cut:band,pass}
      cache.set(key,band)
      return band
    }

    // Consecutive runs are separated by at least one blocked center.
    const STRIDE=Math.ceil(COLS/2)
    const N=SIZE*STRIDE
    const left=new Int16Array(N),right=new Int16Array(N),via=new Int16Array(N),at=new Int16Array(N)
    const end=new Uint32Array(SIZE),built=new Uint32Array(SIZE),seen=new Uint32Array(N)
    const queue=new Uint32Array(N),parent=new Uint32Array(N)
    let version=0
    function solve(boxes,trace=false){
      if(++version===0xffffffff){built.fill(0);seen.fill(0);version=1}
      const bands=boxes.map(exclusions)
      const paths=trace?targets.map(()=>[]):null
      const all=trace||layout?parts.concat(boxes):null
      // Subtract each equipment interval from the precomputed room strips.
      function build(row){
        const id=row.id,base=id*STRIDE,s=row.spans
        built[id]=version
        let n=base
        for(let j=0;j<s.length;j+=2){
          left[n]=s[j];right[n++]=s[j+1]
        }
        const off=(id%(SIZE/2))*2
        for(let j=0;j<bands.length;j++){
          const band=bands[j].cut,r=band[off+1]
          if(!r)continue
          const l=band[off]
          for(let k=base;k<n;k++){
            if(right[k]<l||left[k]>=r)continue
            if(left[k]<l){
              if(right[k]>=r){left[n]=r;right[n++]=right[k]}
              right[k]=l-1
            }else if(right[k]>=r)left[k]=r
            else {--n;left[k]=left[n];right[k]=right[n];k--}
          }
        }
        end[id]=n
      }

      function pathTo(p,x){
        const chain=[]
        while(true){
          const row=rows[Math.floor(p/STRIDE)]
          if(x!==at[p])chain.push(pose(x*STEP,row.y,row.angle))
          chain.push(pose(at[p]*STEP,row.y,row.angle))
          if(p===start)break
          x=via[p];p=parent[p]
        }
        return refine(chain.reverse(),all,entry)
      }

      // All routes enter straight from outside before turning or strafing.
      const first=rows[startPose.angle/YAW*ROWS+startPose.y/STEP],center=startPose.x/STEP
      if(layout&&!clear(entry,startPose,all))return trace?{mask:0,paths}:0
      build(first)
      let start=first.id*STRIDE
      while(start<end[first.id]&&(left[start]>center||right[start]<center))start++
      if(start===end[first.id])return trace?{mask:0,paths}:0
      at[start]=center
      seen[start]=version
      queue[0]=start
      let mask=baseline?baseline.mask:0,head=0,tail=1
      for(const band of bands)mask&=band.pass
      if(trace&&mask)for(let i=0;i<paths.length;i++){
        if(mask&(1<<i))paths[i]=baseline.paths[i]
      }
      while(head<tail){
        const p=queue[head++],row=rows[Math.floor(p/STRIDE)]
        for(const s of row.stops){
          if(mask&(1<<s.i)||left[p]>s.hi||right[p]<s.lo)continue
          const lo=Math.max(left[p],s.lo),hi=Math.min(right[p],s.hi)
          let x=clamp(Math.round(s.x/STEP),lo,hi)
          if(layout){
            let found=-1,best=Infinity
            for(let j=lo;j<=hi;j++){
              const a=approach(targets[s.i],j*STEP,row.y)
              if(Math.abs(x-j)<best&&!all.some(b=>intersects(a,b))){found=j;best=Math.abs(x-j)}
            }
            if(found===-1)continue
            x=found
          }
          mask|=1<<s.i
          if(trace)paths[s.i]=pathTo(p,x)
        }
        if(mask===allMask)break
        for(let j=0;j<row.links.length;j++){
          const {next,edge}=row.links[j]
          if(built[next.id]!==version)build(next)
          for(let q=next.id*STRIDE;q<end[next.id];q++){
            if(seen[q]===version||left[p]>right[q]+1||right[p]+1<left[q])continue
            const lo=Math.max(left[p],left[q]),hi=Math.min(right[p],right[q])
            // At fixed yaw every blocked interval along a cardinal move
            // is at least as long as the obstacle thickness (>= STEP).
            // Two clear adjacent centers therefore certify the whole move.
            let x=lo<=hi?clamp(at[p],lo,hi):-1,z=x
            if(row.d!==next.d||x===-1){
              x=-1
              bridge:for(let m=0;m<3;m++){
                const offset=offsets[m]
                const a=Math.max(left[p],left[q]-offset),b=Math.min(right[p],right[q]-offset)
                if(a>b)continue
                const mid=(a+b)>>1
                for(let k=0;k<=b-a;k++){
                  const u=mid+(k%2?(k+1)/2:-k/2)
                  if(bridgeClear(row,next,edge+m,u,u+offset,bands)){
                    x=u;z=u+offset;break bridge
                  }
                }
              }
              if(x===-1)continue
            }
            seen[q]=version
            if(trace){parent[q]=p;via[q]=x}
            at[q]=z
            queue[tail++]=q
          }
        }
      }
      return trace?{mask,paths}:mask
    }
    baseline=solve([],true)
    return {solve,baseline,gaps,parts,targets,entry,door:geometry?.door,allMask,approach}
  }

  // Shorten the search path and continuously tune the pose at each bend.
  // These are real motion segments, checked with the same sweep as search.
  // The doorway, final heading and stopping position stay fixed.
  function refine(path,boxes,entry){
    const route=[entry,path[0]]
    for(let i=0;i<path.length-1;){
      let j=path.length-1
      while(j>i+1&&!clear(path[i],path[j],boxes))j--
      route.push(path[j])
      i=j
    }
    const cost=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y,.65*R*RAD*delta(a.angle,b.angle))
    for(let pass=0;pass<3;pass++){
      for(let i=2;i<route.length-1;i++){
        const a=route[i-1],b=route[i],c=route[i+1]
        if(clear(a,c,boxes)){
          route.splice(i--,1)
          continue
        }
        const len=cost(a,b)+cost(b,c)
        if(!len)continue
        const f=cost(a,b)/len
        const target=mix(a,c,f)
        // Interpolate along the original yaw direction even across north.
        target.angle=a.angle+(delta(a.angle,b.angle)+delta(b.angle,c.angle))*f
        for(const amount of [.75,.4,.17,.06]){
          const trial=mix(b,target,amount)
          if(cost(a,trial)+cost(trial,c)>=len-EPS)continue
          if(clear(a,trial,boxes)&&clear(trial,c,boxes)){
            route[i]=trial
            break
          }
        }
      }
    }
    return route
  }

  // Equipment shares the route grid. Positions are top-left corners in cm.

  // Staff can reserve these patches for walking or standing. The robot may
  // pass through them, but no equipment return box can extend into them.
  function reserved(room){
    if(!room.reserve)return []
    if(room.layout){
      const {w,h,blocks}=room.layout
      const keep=[doorway(room.layout).strip(80,110)]
      for(const b of blocks)if(b.type==='sink'){
        const {x,y,w,h,side}=b
        if(side%2===0)keep.push({x:x+w/2-25,y:side===0?y+h:y-40,w:50,h:40})
        else keep.push({x:side===1?x-40:x+w,y:y+h/2-25,w:40,h:50})
      }
      return keep.map(b=>({x:Math.max(0,b.x),y:Math.max(0,b.y),
        w:Math.min(w,b.x+b.w)-Math.max(0,b.x),h:Math.min(h,b.y+b.h)-Math.max(0,b.y)})).filter(b=>b.w>0&&b.h>0)
    }
    return [
      {x:30,y:210,w:80,h:60},
      ...FIXTURES.filter(f=>f.dir===-1).map(f=>({x:f.x-25,y:230,w:50,h:40}))
    ]
  }

  function scenario(index=0){
    const items=[
      {id:'cart',label:'Cart',x:130,y:185,w:60,h:40,locked:false},
      {id:'bin',label:'Waste bin',x:230,y:190,w:36,h:36,locked:false},
      {id:'recycle',label:'Recycling bin',x:350,y:165,w:30,h:30,locked:false}
    ]
    const room={items,gaps:[86,80,78],pad:5,reserve:true}
    if(index===1){
      items[0].y=180
      Object.assign(items[2],{x:295,y:190})
    }
    if(index===2)items[1].locked=true
    if(index===3)room.gaps[1]=44
    return room
  }

  const intersects=(a,b)=>a.x<b.x+b.w && b.x<a.x+a.w && a.y<b.y+b.h && b.y<a.y+a.h
  const moved=(a,b)=>a.x!==b.x||a.y!==b.y
  const boxesFor=(items,pad)=>items.map(b=>expand(b,pad))
  function validLayout(items,pad,room){
    const area=floor(room)
    const boxes=boxesFor(items,pad)
    return boxes.every((a,i)=>onFloor(a,area)&&boxes.slice(0,i).every(b=>!intersects(a,b)))
  }
  const moveCount=count

  function candidateList(item,pad,stationary,area){
    const list=[]
    const {w,h}=item
    for(let y=Math.ceil((area.top+pad)/STEP)*STEP;y<=area.bottom-h-pad;y+=STEP){
      for(let x=pad;x<=area.w-w-pad;x+=STEP){
        if(x===item.x && y===item.y)continue
        const box=expand({x,y,w,h},pad)
        if(stationary.some(a=>intersects(a,box)))continue
        list.push({x,y,box,distance:Math.hypot(x-item.x,y-item.y)})
      }
    }
    list.sort((a,b)=>a.distance-b.distance || a.y-b.y || a.x-b.x)
    return list
  }

  function roomPlanner(room){
    const gaps=Array.isArray(room)?room:room.gaps
    const planner=makePlanner(gaps?.slice()??[],room.layout)
    // A position that already makes a fixture unreachable on its own can
    // never regain it by adding another obstacle. Reuse across drag edits.
    const singleCache=new Map()
    function alone(b){
      const key=boxKey(b)
      if(!singleCache.has(key))singleCache.set(key,planner.solve([b]))
      return singleCache.get(key)
    }
    return {...planner,alone}
  }

  function* placementSearch(room,planner,now=planner.solve(room.items,true)){
    const {items,pad}=room
    const old=boxesFor(items,pad)
    const area=floor(room),reservedAreas=reserved(room)
    const fixed=items.map((_,i)=>i).filter(i=>items[i].locked)
    const limit=planner.solve(fixed.map(i=>old[i]))
    const max=count(limit),n=items.length
    const stats={checked:0}
    const budgets=[]
    let best=null,work=0,limited=false
    // Custom rooms can have tens of thousands of positions per object. Seed
    // each move set with spots that preserve all the routes around fixed items.
    function seed(groups,placed,obstacles,mask,k){
      const paths=planner.solve(obstacles,true).paths
      const keep=paths.flatMap((p,i)=>p.length?[planner.approach(planner.targets[i],p.at(-1).x,p.at(-1).y)]:[])
      let distance=0
      for(const {i,spots} of groups){
        const s=spots.find(({box})=>!keep.some(b=>intersects(b,box))&&
          paths.every(path=>path.every((b,j)=>!j||swept(path[j-1],b,box))))
        if(!s)return
        placed[i]={...items[i],x:s.x,y:s.y}
        keep.push(s.box)
        distance+=s.distance
      }
      if(!competitive(mask,k,distance))return
      const actual=planner.solve(boxesFor(placed,pad))
      if(competitive(actual,k,distance))best={items:placed.slice(),mask:actual,score:count(actual),k,distance}
    }

    // Rank by access, then number of relocated objects, then total displacement.
    // The exact current stops must all be retained, even with return error.
    function competitive(mask,k,distance){
      if((mask&now.mask)!==now.mask)return false
      if(!best)return true
      const score=count(mask)
      return score>best.score || (score===best.score &&
        (k<best.k || (k===best.k && distance<best.distance-1e-8)))
    }
    for(let k=0;k<=n-fixed.length;k++){
      if(!best||best.score<max){
        for(let set=0;set<1<<n;set++){
          if(moveCount(set)!==k || fixed.some(i=>set&(1<<i)))continue
          const still=[],ids=[]
          for(let i=0;i<n;i++){
            if(set&(1<<i))ids.push(i)
            else still.push(items[i])
          }
          if(!validLayout(still,pad,room))continue
          const obstacles=boxesFor(still,pad)
          if(obstacles.some(b=>reservedAreas.some(a=>intersects(a,b))))continue
          const ceiling=planner.solve(obstacles)
          stats.checked++
          if(!competitive(ceiling,k,0))continue
          const placed=items.slice()
          const groups=ids.map(i=>({i,spots:candidateList(items[i],pad,obstacles.concat(reservedAreas,area.avoid),area)}))
          groups.sort((a,b)=>a.spots.length-b.spots.length)
          // Bound refinement time per move set. Always verify the actual
          // routes, even when a minimum-distance search ends early.
          if(room.layout&&k)seed(groups,placed,obstacles,ceiling,k)
          const deadline=room.layout?performance.now()+(k===n?560:240):Infinity
          let expired=false
          const visit=function* (level,mask,distance){
            if(level===k){
              best={items:placed.slice(),mask,score:count(mask),k,distance}
              return
            }
            const {i,spots}=groups[level]
            for(const s of spots){
              const cost=distance+s.distance
              // Later positions are farther away. Adding another object can
              // only remove routes. The bound is safe for the entire suffix.
              if(!competitive(mask,k,cost))break
              if(expired)return
              if(++work%(room.layout?8:24)===0){
                yield {k,checked:stats.checked}
                if(room.layout&&performance.now()>deadline){limited=expired=true;return}
              }
              if(obstacles.some(b=>intersects(b,s.box)))continue
              const possible=mask&planner.alone(s.box)
              if(!competitive(possible,k,cost))continue
              obstacles.push(s.box)
              const actual=obstacles.length===1?possible:planner.solve(obstacles)
              stats.checked++
              if(competitive(actual,k,cost)){
                placed[i]={...items[i],x:s.x,y:s.y}
                yield* visit(level+1,actual,cost)
              }
              obstacles.pop()
            }
          }
          yield* visit(0,ceiling,0)
        }
      }
      budgets.push(best)
    }
    const trace=p=>({...p,route:planner.solve(boxesFor(p.items,pad),true)})
    const results=new Map()
    for(const p of budgets)if(p&&!results.has(p))results.set(p,trace(p))
    return {now,limit,limited,budgets:budgets.map(p=>results.get(p)||null),best:results.get(best)||null}
  }

  // Grow the floor markings around the chosen positions. The original
  // clearance belongs to each item, even if the other items also move.
  function parkingPlan(room,planner,plan){
    const area=floor(room),initial=boxesFor(plan.items,room.pad),keepClear=reserved(room).concat(area.avoid)
    const paths=plan.route.paths
    if(room.layout)paths.forEach((p,i)=>{
      if(p.length)keepClear.push(planner.approach(planner.targets[i],p.at(-1).x,p.at(-1).y))
    })
    const eligible=plan.items.map((_,i)=>i).filter(i=>!plan.items[i].locked)
    // Count independent 5 cm parking choices, including the center mark.
    const choices=(z,b)=>(1+(z.w-b.w)/STEP)*(1+(z.h-b.h)/STEP)
    function largest(i,zones){
      const b=initial[i],item=plan.items[i],others=zones.filter((_,j)=>j!==i).concat(keepClear)
      let best=b,score=choices(b,item)
      function fits(zone){
        if(others.some(o=>intersects(o,zone)))return false
        for(const path of paths)for(let j=1;j<path.length;j++){
          if(!swept(path[j-1],path[j],zone))return false
        }
        return true
      }
      if(room.layout){
        // Grow one edge at a time in several orders. Every accepted rectangle
        // clears the walls, other zones and the full sweep of each route.
        const edges=[[-1,0,1,0],[1,0,0,0],[0,-1,0,1],[0,1,0,0]]
        for(const order of [[0,1,2,3],[2,3,0,1],[1,3,0,2],[0,2,1,3]]){
          let z=b
          for(const side of order){
            const [dx,dy,mx,my]=edges[side]
            const dist=[z.x,area.w-z.x-z.w,z.y,area.bottom-z.y-z.h][side]
            const grow=n=>({x:z.x-mx*n,y:z.y-my*n,w:z.w+Math.abs(dx)*n,h:z.h+Math.abs(dy)*n})
            let lo=0,hi=Math.floor(dist/STEP)
            while(lo<hi){
              const mid=Math.ceil((lo+hi)/2)
              if(fits(grow(mid*STEP)))lo=mid
              else hi=mid-1
            }
            z=grow(lo*STEP)
          }
          const n=choices(z,item)
          if(n>score){score=n;best=z}
        }
        return best
      }
      // For a fixed vertical interval, both horizontal sides can grow
      // independently. The union of the two strips is the full box.
      function widthLimit(z,left){
        let lo=0,hi=Math.floor((left?z.x:area.w-z.x-z.w)/STEP)
        while(lo<hi){
          const m=Math.ceil((lo+hi)/2),extra=m*STEP
          if(fits({...z,x:z.x-(left?extra:0),w:z.w+extra}))lo=m
          else hi=m-1
        }
        return lo*STEP
      }
      for(let top=b.y;top>=area.top;top-=STEP){
        for(let end=b.y+b.h;end<=area.bottom;end+=STEP){
          const z={x:b.x,y:top,w:b.w,h:end-top}
          if(!fits(z))break
          const l=widthLimit(z,true),r=widthLimit(z,false)
          z.x-=l;z.w+=l+r
          const n=choices(z,item)
          if(n>score&&fits(z)){score=n;best=z}
        }
      }
      return best
    }
    // Try every order of allocating spare space, retaining the highest
    // product of choices. This is a heuristic for zone size, not a claim
    // of globally optimal rectangles or a new robot route.
    let zones=initial,total=0
    function assign(current,left){
      if(!left.length){
        const n=eligible.reduce((v,i)=>v*choices(current[i],plan.items[i]),1)
        if(n>total){total=n;zones=current}
        return
      }
      for(const i of left){
        const next=current.slice()
        next[i]=largest(i,current)
        assign(next,left.filter(j=>j!==i))
      }
    }
    assign(initial,eligible)
    const misses=[]
    for(const i of eligible){
      if(!moved(room.items[i],plan.items[i]))continue
      const trial=returnTest(room,planner,plan,zones,i,room.items[i])
      misses.push(trial||{i,occupied:true})
    }
    return {zones,misses,total}
  }

  // A missed return is a separate observation. Keep every other item at its
  // planned position and recompute actual access, including alternate paths.
  function returnTest(room,planner,plan,zones,i,point){
    if(plan.items[i].locked)return null
    const item={...plan.items[i],x:point.x,y:point.y}
    const items=plan.items.slice()
    items[i]=item
    if(!validLayout(items,0,room))return null
    const z=zones[i]
    const dest={...item,x:clamp(item.x,z.x,z.x+z.w-item.w),y:clamp(item.y,z.y,z.y+z.h-item.h)}
    const route=planner.solve(items,true)
    return {i,items,route,dest,lost:plan.mask&~route.mask,inside:!moved(item,dest),
      reserved:reserved(room).some(b=>intersects(item,b))}
  }


  return { asDesign,structure,doorway,intersects,floor,parkingPlan, returnTest, ALL, STEP, FIXTURES, clamp, fixtures, count, expand, onFloor, free, clear, delta, mix,
    scenario, roomPlanner, placementSearch, moved, validLayout, reserved }
})()
