// Study Orbit: a small 3D scene projected onto a 2D canvas, without libraries.
export function orbitProgress(tasks) {
  const total = tasks.length;
  const done = tasks.filter(task => task.completed).length;
  return { total, done, percent: total ? Math.round(done / total * 100) : 0, fraction: total ? done / total : 0 };
}

export function createStudyOrbit(canvas, rotateButton) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { update() {} };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let progress = orbitProgress([]), yaw = .55, pitch = -.33;
  let playing = !reduced.matches, dragging = false, lastX = 0, lastY = 0;
  let frame = 0, previous = 0, visible = true;
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const tau = Math.PI * 2;
  const vertices = [[0,-1.34,0], [0,1.34,0], ...Array.from({length:6}, (_, i) => [Math.cos(i*tau/6),0,Math.sin(i*tau/6)])];
  const faces = Array.from({length:6}, (_,i) => [[0,2+i,2+(i+1)%6],[1,2+(i+1)%6,2+i]]).flat();
  const palette = ['#d3c8ff','#aa94ff','#8665dc','#654cb5','#b29bff','#e1d7ff','#7251c6','#a487fa','#514197','#9477e1','#d0bfff','#8062cf'];
  function syncButton() { rotateButton.setAttribute('aria-pressed', String(playing)); rotateButton.querySelector('.orbit-toggle-icon').textContent = playing ? 'Ⅱ' : '▶'; }
  function draw() {
    const w=canvas.clientWidth, h=canvas.clientHeight;
    if (!w || !h) return;
    const dpr=Math.min(devicePixelRatio||1,2);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    const cx=w/2,cy=h/2, scale=Math.min(w/4.9,h/3.7);
    const glow=ctx.createRadialGradient(cx,cy,0,cx,cy,Math.min(w,h)*.47);
    glow.addColorStop(0,'rgba(151,115,255,.35)');glow.addColorStop(1,'rgba(151,115,255,0)');ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
    // Rotate each 3D point around Y and X, then apply perspective projection.
    function project([x,y,z]) {
      const a=x*Math.cos(yaw)+z*Math.sin(yaw), b=-x*Math.sin(yaw)+z*Math.cos(yaw);
      const c=y*Math.cos(pitch)-b*Math.sin(pitch), d=y*Math.sin(pitch)+b*Math.cos(pitch);
      const perspective=6/(6-d);
      return {x:cx+a*scale*perspective,y:cy+c*scale*perspective,z:d};
    }
    const objects=[];
    const ringPoint=(angle,radius,tilt)=>[radius*Math.cos(angle),radius*Math.sin(angle)*Math.sin(tilt),radius*Math.sin(angle)*Math.cos(tilt)];
    // Two tilted orbits, with the bright arc proportional to actual task progress.
    for (const [radius,tilt,main] of [[1.87,.17,true],[2.12,-.45,false]]) {
      for(let i=0;i<96;i++) {
        const a=project(ringPoint(i*tau/96,radius,tilt)), b=project(ringPoint((i+1)*tau/96,radius,tilt));
        const lit=main && (i+.5)/96<=progress.fraction;
        objects.push({z:(a.z+b.z)/2,draw(){ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle=lit?'#dcffac':main?'rgba(209,194,255,.48)':'rgba(185,165,255,.22)';ctx.lineWidth=lit?2.8:1;ctx.lineCap='round';ctx.stroke();}});
      }
    }
    // A rotating faceted crystal, drawn from back to front by depth.
    const projected=vertices.map(project);
    faces.forEach((face,i)=>{
      const pts=face.map(index=>projected[index]);
      objects.push({z:pts.reduce((sum,p)=>sum+p.z,0)/3,draw(){
        ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);pts.slice(1).forEach(p=>ctx.lineTo(p.x,p.y));ctx.closePath();
        const gradient=ctx.createLinearGradient(pts[0].x,pts[0].y,cx,cy+scale*.85);
        gradient.addColorStop(0,palette[i]);gradient.addColorStop(1,i%2?'#4b347f':'#9b81ed');
        ctx.fillStyle=gradient;ctx.fill();ctx.strokeStyle='rgba(236,226,255,.45)';ctx.lineWidth=.85;ctx.stroke();
      }});
    });
    for(let i=0;i<12;i++){
      const p=project(ringPoint(i*tau/12,1.87,.17));const lit=(i+.5)/12<=progress.fraction;
      objects.push({z:p.z,draw(){ctx.beginPath();ctx.arc(p.x,p.y,lit?3.5:2,0,tau);ctx.fillStyle=lit?'#e7ffbd':'#b0a1e7';if(lit){ctx.shadowColor='#d9ffae';ctx.shadowBlur=9;}ctx.fill();ctx.shadowBlur=0;}});
    }
    objects.sort((a,b)=>a.z-b.z).forEach(o=>o.draw());
  }
  function tick(time){frame=0;if(!playing||!visible||document.hidden)return;if(previous)yaw+=(Math.min(time-previous,40)/1000)*.42;previous=time;draw();frame=requestAnimationFrame(tick);}
  function schedule(){if(frame)cancelAnimationFrame(frame);frame=0;previous=0;draw();if(playing&&visible&&!document.hidden)frame=requestAnimationFrame(tick);}
  function setPlaying(value){playing=value;syncButton();schedule();}
  rotateButton.addEventListener('click',()=>setPlaying(!playing));
  canvas.addEventListener('pointerdown',e=>{dragging=true;lastX=e.clientX;lastY=e.clientY;canvas.setPointerCapture(e.pointerId);setPlaying(false);});
  canvas.addEventListener('pointermove',e=>{if(!dragging)return;yaw+=(e.clientX-lastX)*.013;pitch=clamp(pitch+(e.clientY-lastY)*.012,-1.25,1.25);lastX=e.clientX;lastY=e.clientY;draw();});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,()=>{dragging=false;});
  canvas.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(e.key))return;e.preventDefault();setPlaying(false);if(e.key==='Home'){yaw=.55;pitch=-.33;}else if(e.key==='ArrowLeft')yaw-=.18;else if(e.key==='ArrowRight')yaw+=.18;else pitch=clamp(pitch+(e.key==='ArrowUp'?-.15:.15),-1.25,1.25);draw();});
  reduced.addEventListener('change',()=>setPlaying(!reduced.matches));
  document.addEventListener('visibilitychange',schedule);
  new ResizeObserver(draw).observe(canvas);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;schedule();}).observe(canvas);
  syncButton();schedule();
  return { update(tasks){progress=orbitProgress(tasks);draw();} };
}
